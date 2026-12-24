<?php

namespace App\Portail;

use App\Entity\ReglagesPortail;
use Doctrine\ORM\EntityManagerInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * Réglages du portail (#504) : mode « sur place » ou « en ligne », et phrases de présence (« 12 joueurs ici »). Un texte
 * laissé vide par le musée est celui du mode.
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
     * Ce que reçoivent les pages (attribut `data-reglages` de `<body>`, lu par `assets/portail/navinum.js`).
     *
     * @return array{mode: string, presence: array<string, array{un: string, plusieurs: string}>}
     */
    #[AsTwigFunction('reglages_portail')]
    public function pourLesPages(): array
    {
        $reglages = $this->lire();
        $mode = $reglages->getMode() ?? ReglagesPortail::EN_LIGNE;
        $presence = [];
        foreach (ReglagesPortail::LIEUX as $lieu) {
            $presence[$lieu] = ($reglages->getPresence()[$lieu] ?? []) + self::PRESENCE[$mode];
        }

        return ['mode' => $mode, 'presence' => $presence];
    }

    /** « 12 joueurs ici » : la même phrase que dans le navigateur (`assets/portail/presence.js`). */
    #[AsTwigFunction('phrase_presence')]
    public function phrase(string $lieu, int $nombre): string
    {
        return str_replace('{n}', (string) $nombre, $this->pourLesPages()['presence'][$lieu][$nombre > 1 ? 'plusieurs' : 'un']);
    }
}
