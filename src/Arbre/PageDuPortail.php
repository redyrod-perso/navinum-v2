<?php

namespace App\Arbre;

use App\Entity\Exposition;
use App\Entity\Media;
use App\Entity\ReglagesPortail;
use App\Portail\Reglages;
use App\Portail\Scenes;
use App\Service\ModeBorne;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Validator\ConstraintViolationInterface;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * Page du portail dans l'admin (#820) : tout ce que le visiteur voit du portail, réglé d'un coup. La page garde ses changements et ne
 * les envoie qu'à « Mettre en ligne » : enregistrés tous ensemble, ou aucun. Administrateur seulement.
 *
 * Changements, seulement ce qui change :
 * {
 *   "ordre": ["<exposition>", …],                       // toutes celles de la page
 *   "mode": "en_ligne",                                 // pages communes
 *   "presence": { "musee": { "un": "", "plusieurs": "{n} curieux" } },
 *   "expositions": { "<exposition>": { "visible": true, "synopsis": "", "question": "", "reponse": "", "mode": "sur_place",
 *                                      "couleur": "#5cc2b5" ou null (celle du thème), "forme": "globe" } }
 * }
 */
final class PageDuPortail
{
    private const TEXTES = ['synopsis', 'question', 'reponse'];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ArbreDuMusee $arbre,
        private readonly Reglages $reglages,
        private readonly Scenes $scenes,
        private readonly ValidatorInterface $validateur,
    ) {
    }

    /**
     * Expositions dans l'ordre du portail, en préparation et sans jeu comprises ; les terminées, seulement comptées. `etat` : à renvoyer
     * pour mettre en ligne.
     *
     * @return array<string, mixed>
     */
    public function lire(): array
    {
        $toutes = $this->arbre->toutesLesExpositions();
        $reglages = $this->reglages->lire();
        $expositions = array_map($this->exposition(...), self::montrables($toutes));

        return [
            'etat' => self::etat($expositions, $reglages),
            'expositions' => $expositions,
            'terminees' => \count($toutes) - \count($expositions),
            'mode' => $reglages->getMode(),
            'presence' => self::presence($reglages),
        ];
    }

    /**
     * @param array<mixed> $changements voir la classe
     *
     * @throws ActionRefusee rien n'est enregistré ; `erreurs` : par champ (`mode`, `presence.musee.un`, `<exposition>.question`)
     */
    public function mettreEnLigne(array $changements, string $etat): void
    {
        $this->arbre->ensemble(function () use ($changements, $etat): void {
            $toutes = $this->arbre->toutesLesExpositions();
            $expositions = self::montrables($toutes);
            $reglages = $this->reglages->lire();
            if (!hash_equals(self::etat(array_map($this->exposition(...), $expositions), $reglages), $etat)) {
                throw ActionRefusee::conflit('Le portail a changé : quelqu\'un d\'autre vient de le modifier. Relis tes changements, puis recommence.');
            }
            $rangees = $this->appliquer($changements, $expositions, $reglages);
            $erreurs = [];
            foreach (self::objet($changements, 'expositions') as $id => $champs) {
                $exposition = self::parId($expositions, (string) $id);
                // Un champ qu'on ne change pas ici, ancien et invalide, n'empêche pas la mise en ligne
                $verifies = array_map(static fn (string $c): string => \in_array($c, ['couleur', 'forme'], true) ? 'scene' : $c, array_keys($champs));
                if ([] !== array_intersect(['question', 'reponse'], $verifies)) {
                    $verifies = [...$verifies, 'question', 'reponse'];
                }
                /** @var ConstraintViolationInterface $erreur */
                foreach ($this->validateur->validate($exposition) as $erreur) {
                    $champ = strtok($erreur->getPropertyPath(), '.[') ?: '';
                    if (\in_array($champ, $verifies, true)) {
                        $erreurs["$id.$champ"] ??= (string) $erreur->getMessage();
                    }
                }
            }
            if (isset($changements['mode']) || isset($changements['presence'])) {
                foreach ($this->validateur->validate($reglages) as $erreur) {
                    $erreurs[str_replace(['][', '[', ']'], ['.', '.', ''], $erreur->getPropertyPath())] ??= (string) $erreur->getMessage();
                }
                $this->em->persist($reglages);
            }
            if ([] !== $erreurs) {
                throw ActionRefusee::regle(reset($erreurs), ['erreurs' => $erreurs]);
            }
            if ($rangees !== $expositions) {
                // Les terminées gardent leur rang
                $this->arbre->rangerToutes(array_map(static function (Exposition $e) use ($expositions, &$rangees): Exposition {
                    return \in_array($e, $expositions, true) ? array_shift($rangees) : $e;
                }, $toutes));
            }
        });
    }

    /**
     * Le portail avec ces changements, pour l'aperçu : des copies, que Doctrine n'enregistre jamais. Une saisie en cours (réponse encore vide,
     * texte trop long) est montrée telle quelle.
     *
     * @param array<mixed> $changements
     *
     * @return array{list<Exposition>, ReglagesPortail} les expositions que verrait le visiteur, dans l'ordre ; les réglages
     */
    public function essayer(array $changements): array
    {
        $copies = array_map(static fn (Exposition $e): Exposition => clone $e, self::montrables($this->arbre->toutesLesExpositions()));
        $reglages = clone $this->reglages->lire();
        $rangees = $this->appliquer($changements, $copies, $reglages);

        return [array_values(array_filter($rangees, static fn (Exposition $e): bool => $e->estDansLePortail())), $reglages];
    }

    /**
     * @param array<mixed>     $changements
     * @param list<Exposition> $expositions
     *
     * @return list<Exposition> dans l'ordre voulu
     */
    private function appliquer(array $changements, array $expositions, ReglagesPortail $reglages): array
    {
        self::connus($changements, ['ordre', 'mode', 'presence', 'expositions']);
        if (isset($changements['mode'])) {
            $reglages->setMode(self::mode($changements['mode']));
        }
        $presence = $reglages->getPresence();
        foreach (self::objet($changements, 'presence') as $lieu => $textes) {
            self::connus([$lieu => 1], ReglagesPortail::LIEUX);
            self::connus($textes, ReglagesPortail::NOMBRES);
            foreach ($textes as $nombre => $texte) {
                $presence[$lieu][$nombre] = self::texte($texte);
            }
        }
        $reglages->setPresence($presence);
        foreach (self::objet($changements, 'expositions') as $id => $champs) {
            $this->regler(self::parId($expositions, (string) $id), $champs);
        }
        if (!isset($changements['ordre'])) {
            return $expositions;
        }
        $ordre = $changements['ordre'];
        $ids = array_map(self::id(...), $expositions);
        if (!\is_array($ordre) || !array_is_list($ordre) || \count($ordre) !== \count($ids) || $ordre !== array_filter($ordre, \is_string(...)) || [] !== array_diff($ids, $ordre)) {
            throw self::malForme();
        }

        return array_map(static fn (string $id): Exposition => self::parId($expositions, $id), $ordre);
    }

    /** @param array<string, mixed> $champs */
    private function regler(Exposition $exposition, array $champs): void
    {
        self::connus($champs, ['visible', 'mode', 'couleur', 'forme', ...self::TEXTES]);
        foreach ($champs as $champ => $valeur) {
            match ($champ) {
                'visible' => $exposition->setEnPreparation(!(\is_bool($valeur) ? $valeur : throw self::malForme())),
                'mode' => $exposition->setMode(self::mode($valeur)),
                'synopsis' => $exposition->setSynopsis(trim(self::texte($valeur)) ?: null),
                'question' => $exposition->setQuestion(self::texte($valeur)),
                'reponse' => $exposition->setReponse(self::texte($valeur)),
                default => null, // la scène, plus bas
            };
        }
        if (!\array_key_exists('couleur', $champs) && !\array_key_exists('forme', $champs)) {
            return;
        }
        $scene = self::sceneAChanger($exposition) ?? throw ActionRefusee::regle('Choisis d\'abord une image pour cette scène.', ['erreurs' => [self::id($exposition).'.scene' => 'Choisis d\'abord une image pour cette scène.']]);
        foreach (['couleur', 'forme'] as $champ) {
            if (!\array_key_exists($champ, $champs)) {
                continue;
            }
            if (null === $champs[$champ]) {
                unset($scene[$champ]);
            } else {
                $scene[$champ] = self::texte($champs[$champ]);
            }
        }
        if ([] !== $refus = array_intersect_key(Scenes::erreursDeFormat($scene), ['couleur' => 1, 'forme' => 1])) {
            throw ActionRefusee::regle(reset($refus), ['erreurs' => [self::id($exposition).'.scene' => reset($refus)]]);
        }
        $exposition->setScene($scene);
    }

    /**
     * La scène composée, ou celle que le portail tire de l'image de l'exposition, si elle est dans la médiathèque : elle devient alors une
     * scène composée. Null : rien à colorer.
     *
     * @return array<string, mixed>|null
     */
    private static function sceneAChanger(Exposition $exposition): ?array
    {
        $scene = $exposition->getScene();
        if (null !== $scene && [] === Scenes::erreursDeFormat($scene)) {
            return $scene;
        }
        $image = (string) $exposition->getLogo();

        return str_starts_with($image, Media::DOSSIER_PUBLIC) ? ['sol' => ['image' => $image]] : null;
    }

    /** @return array<string, mixed> */
    private function exposition(Exposition $e): array
    {
        $scene = $this->scenes->pourExposition($e);
        $parcours = $e->getParcours()->toArray();
        usort($parcours, static fn ($a, $b): int => [$a->getOrdre() ?? \PHP_INT_MAX, $a->getLibelle()] <=> [$b->getOrdre() ?? \PHP_INT_MAX, $b->getLibelle()]);

        return [
            'id' => self::id($e),
            'libelle' => $e->getLibelle(),
            'image' => $e->getLogo(),
            'jeux' => array_sum(array_map(static fn ($p): int => $p->getParcoursInteractifs()->count(), $parcours)),
            'parcours' => array_map(static fn ($p): array => ['id' => self::id($p), 'libelle' => $p->getLibelle()], $parcours),
            // Jeux qui ne sauraient pas tourner sur un écran partagé, si elle se jouait sur place
            'sans_borne' => ModeBorne::incompatibles((clone $e)->setMode(ReglagesPortail::SUR_PLACE)),
            'visible' => !$e->isEnPreparation(),
            'synopsis' => (string) $e->getSynopsis(),
            'question' => (string) $e->getQuestion(),
            'reponse' => (string) $e->getReponse(),
            'mode' => $e->getMode(),
            'couleur' => $scene['couleur'],
            'forme' => $scene['forme'],
            'scene_reglable' => null !== self::sceneAChanger($e),
        ];
    }

    /** @return array<string, array<string, string>> tous les lieux et nombres ; vide : le texte du mode */
    private static function presence(ReglagesPortail $reglages): array
    {
        $presence = [];
        foreach (ReglagesPortail::LIEUX as $lieu) {
            foreach (ReglagesPortail::NOMBRES as $nombre) {
                $presence[$lieu][$nombre] = $reglages->getPresence()[$lieu][$nombre] ?? '';
            }
        }

        return $presence;
    }

    /**
     * Change dès que quelqu'un règle autrement ce que cette page règle.
     *
     * @param list<array<string, mixed>> $expositions
     */
    private static function etat(array $expositions, ReglagesPortail $reglages): string
    {
        $regles = array_map(static fn (array $e): array => array_intersect_key($e, array_flip(['id', 'visible', 'mode', 'couleur', 'forme', ...self::TEXTES])), $expositions);

        return substr(hash('sha256', json_encode([$regles, $reglages->getMode(), self::presence($reglages)], \JSON_THROW_ON_ERROR | \JSON_INVALID_UTF8_SUBSTITUTE)), 0, 20);
    }

    /**
     * @param list<Exposition> $toutes
     *
     * @return list<Exposition>
     */
    private static function montrables(array $toutes): array
    {
        return array_values(array_filter($toutes, static fn (Exposition $e): bool => !$e->estTerminee()));
    }

    /** @param list<Exposition> $expositions */
    private static function parId(array $expositions, string $id): Exposition
    {
        foreach ($expositions as $exposition) {
            if (self::id($exposition) === $id) {
                return $exposition;
            }
        }
        throw self::malForme();
    }

    private static function id(object $element): string
    {
        return $element->getId()->toRfc4122();
    }

    private static function mode(mixed $valeur): string
    {
        return \in_array($valeur, ReglagesPortail::MODES, true) ? $valeur : throw ActionRefusee::regle('Mode inconnu.');
    }

    private static function texte(mixed $valeur): string
    {
        return \is_string($valeur) ? $valeur : throw self::malForme();
    }

    /**
     * @param array<mixed> $valeurs
     *
     * @return array<array<mixed>> un objet d'objets, vide s'il est absent
     */
    private static function objet(array $valeurs, string $cle): array
    {
        $objet = $valeurs[$cle] ?? [];
        if (!\is_array($objet) || $objet !== array_filter($objet, \is_array(...))) {
            throw self::malForme();
        }

        return $objet;
    }

    /**
     * @param array<mixed> $valeurs
     * @param list<string> $cles
     */
    private static function connus(array $valeurs, array $cles): void
    {
        if ([] !== array_diff(array_map(strval(...), array_keys($valeurs)), $cles)) {
            throw self::malForme();
        }
    }

    private static function malForme(): ActionRefusee
    {
        return ActionRefusee::regle('Ces changements ne se lisent pas : recharge la page.');
    }
}
