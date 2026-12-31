<?php

namespace App\Portail;

use App\Entity\ReglagesPortail;
use Doctrine\ORM\EntityManagerInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * Réglages du portail (#504) : mode « sur place » ou « en ligne », et phrases de présence (« 12 joueurs ici »). Un texte
 * laissé vide par le musée est celui du mode. Le mode du portail vaut pour ses pages communes ; une exposition a le sien (#313).
 */
final class Reglages
{
    /** Phrases de présence de chaque mode, les mêmes pour tous les lieux. */
    public const PRESENCE = [
        ReglagesPortail::SUR_PLACE => ['un' => '{n} joueur ici', 'plusieurs' => '{n} joueurs ici'],
        ReglagesPortail::EN_LIGNE => ['un' => '{n} joueur en ligne', 'plusieurs' => '{n} joueurs en ligne'],
    ];

    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /** Réglages enregistrés, ou ceux de départ (en ligne, aucun texte personnalisé). */
    public function lire(): ReglagesPortail
    {
        return $this->em->find(ReglagesPortail::class, ReglagesPortail::ID) ?? new ReglagesPortail();
    }

    /**
     * Ce que reçoivent les pages (attribut `data-reglages` de `<body>`, lu par `assets/portail/navinum.js`) : le mode de la
     * page, et les phrases des deux modes, car une page commune parle d'expositions qui ont chacune le leur (#313).
     *
     * @param string|null          $mode     celui de l'exposition de la page ; null (page commune) : celui du portail
     * @param ReglagesPortail|null $reglages null : ceux enregistrés ; aperçu de l'admin (#820) : ceux qu'on essaie
     *
     * @return array{mode: string, presence: array<string, array<string, array{un: string, plusieurs: string}>>} phrases par mode, puis par lieu
     */
    #[AsTwigFunction('reglages_portail')]
    public function pourLesPages(?string $mode = null, ?ReglagesPortail $reglages = null): array
    {
        $reglages ??= $this->lire();
        $presence = [];
        foreach (ReglagesPortail::MODES as $possible) {
            foreach (ReglagesPortail::LIEUX as $lieu) {
                $presence[$possible][$lieu] = ($reglages->getPresence()[$lieu] ?? []) + self::PRESENCE[$possible];
            }
        }

        return ['mode' => $mode ?? $reglages->getMode() ?? ReglagesPortail::EN_LIGNE, 'presence' => $presence];
    }

    /** « 12 joueurs ici », dans le mode du portail : la même phrase que dans le navigateur (`assets/portail/presence.js`). */
    #[AsTwigFunction('phrase_presence')]
    public function phrase(string $lieu, int $nombre): string
    {
        ['mode' => $mode, 'presence' => $presence] = $this->pourLesPages();

        return str_replace('{n}', (string) $nombre, $presence[$mode][$lieu][$nombre > 1 ? 'plusieurs' : 'un']);
    }
}
