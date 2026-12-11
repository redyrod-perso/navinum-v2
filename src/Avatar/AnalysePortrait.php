<?php

namespace App\Avatar;

use App\Entity\Visiteur;
use App\Service\AvatarReglages;

/**
 * Composition d'un avatar à partir d'une photo (#405), côté serveur : vérifie l'image, la fait analyser
 * (`AnalyseurPortrait`) avec une consigne fixe et un schéma tiré du catalogue du créateur, et ne garde de la réponse
 * que les réglages demandés à une valeur connue (le reste est ignoré). Le navigateur y ajoute les couleurs qu'il a
 * mesurées, puis `NavinumAPI.avatar.reglagesDepuis()` ; le joueur retouche dans le créateur.
 *
 * Rien n'est stocké : l'image reste en mémoire le temps de l'appel.
 */
final class AnalysePortrait
{
    /** Réglages demandés au modèle (essai du 11/12 : la forme du visage n'est pas fiable, le joueur la choisit) */
    public const REGLAGES_DEMANDES = ['coupe', 'cheveux', 'peau', 'accessoire'];
    /**
     * Poids maximal de l'image (le navigateur l'envoie recadrée et réduite à 512 px : quelques dizaines de Ko). En base64
     * dans du JSON, elle tient sous la limite de 1 MB des corps `/api/*` fixée par le Caddyfile.
     */
    public const POIDS_MAX = 700_000;
    /** Côté maximal de l'image, en pixels */
    public const COTE_MAX = 1024;
    /** Âge en dessous duquel l'analyse demande l'accord des parents (pas encore recueilli : refusée) */
    public const AGE_MIN = 15;

    public function __construct(private readonly AnalyseurPortrait $analyseur)
    {
    }

    public function disponible(): bool
    {
        return $this->analyseur->disponible();
    }

    /**
     * Le visiteur peut-il envoyer une photo ? Non s'il a déclaré une date de naissance de moins de 15 ans (accord des
     * parents non recueilli à ce jour) ; il garde le mode « couleurs seulement » du navigateur, sans envoi.
     */
    public function autorise(Visiteur $visiteur, ?\DateTimeImmutable $maintenant = null): bool
    {
        $naissance = $visiteur->getDateNaissance();
        if (null === $naissance) {
            return true;
        }

        return $naissance->diff($maintenant ?? new \DateTimeImmutable('today'))->y >= self::AGE_MIN;
    }

    /**
     * Octets et type d'une image JPEG ou WebP envoyée en base64 (avec ou sans préfixe `data:`), vérifiée sur son
     * contenu (pas sur le type annoncé), son poids et ses dimensions, sans rien écrire sur le disque.
     *
     * @return array{0: string, 1: string} octets, type
     *
     * @throws \InvalidArgumentException message pour le visiteur
     */
    public static function image(mixed $donnee): array
    {
        if (!\is_string($donnee) || '' === $donnee) {
            throw new \InvalidArgumentException('Image manquante.');
        }
        if (str_starts_with($donnee, 'data:')) {
            $virgule = strpos($donnee, ',');
            $donnee = false === $virgule ? '' : substr($donnee, $virgule + 1);
        }
        if (\strlen($donnee) > (int) ceil(self::POIDS_MAX * 4 / 3) + 4) {
            throw new \InvalidArgumentException('Image trop lourde (700 Ko au plus).');
        }
        $octets = base64_decode($donnee, true);
        if (false === $octets || '' === $octets) {
            throw new \InvalidArgumentException('Image illisible.');
        }
        if (\strlen($octets) > self::POIDS_MAX) {
            throw new \InvalidArgumentException('Image trop lourde (700 Ko au plus).');
        }
        $type = match (true) {
            str_starts_with($octets, "\xFF\xD8\xFF") => 'image/jpeg',
            str_starts_with($octets, 'RIFF') && 'WEBP' === substr($octets, 8, 4) => 'image/webp',
            default => null,
        };
        $taille = null === $type ? false : @getimagesizefromstring($octets);
        if (null === $type || false === $taille || ($taille['mime'] ?? null) !== $type) {
            throw new \InvalidArgumentException('Image refusée : JPEG ou WebP seulement.');
        }
        if ($taille[0] < 1 || $taille[1] < 1 || $taille[0] > self::COTE_MAX || $taille[1] > self::COTE_MAX) {
            throw new \InvalidArgumentException(\sprintf('Image refusée : %d px de côté au plus.', self::COTE_MAX));
        }

        return [$octets, $type];
    }

    /**
     * Réglages proposés pour ce portrait : seulement ceux de `REGLAGES_DEMANDES`, à une valeur du catalogue.
     *
     * @return array<string, string>
     *
     * @throws AnalyseImpossible
     */
    public function analyser(string $image, string $type): array
    {
        $reponse = $this->analyseur->analyser($image, $type, self::schema(), self::consigne());
        $valeurs = AvatarReglages::valeurs();
        $proposition = [];
        foreach (self::REGLAGES_DEMANDES as $cle) {
            if (\in_array($reponse[$cle] ?? null, $valeurs[$cle], true)) {
                $proposition[$cle] = $reponse[$cle];
            }
        }

        return $proposition;
    }

    /**
     * Schéma JSON de la réponse : chaque réglage demandé, parmi les valeurs du catalogue.
     *
     * @return array<string, mixed>
     */
    public static function schema(): array
    {
        $valeurs = AvatarReglages::valeurs();
        $proprietes = [];
        foreach (self::REGLAGES_DEMANDES as $cle) {
            $proprietes[$cle] = ['type' => 'string', 'enum' => $valeurs[$cle]];
        }

        return ['type' => 'object', 'properties' => $proprietes, 'required' => self::REGLAGES_DEMANDES, 'additionalProperties' => false];
    }

    /** Consigne fixe : choisir parmi les valeurs connues, ne rien décrire d'autre. */
    public static function consigne(): string
    {
        $catalogue = AvatarReglages::catalogue();
        $lignes = [];
        foreach (self::REGLAGES_DEMANDES as $cle) {
            $choix = [];
            foreach ($catalogue['formes'][$cle] ?? $catalogue['couleurs'][$cle] as $id => $libelle) {
                $choix[] = $id.' ('.(\is_array($libelle) ? $libelle[0] : $libelle).')';
            }
            $lignes[] = '- '.$cle.' ('.mb_strtolower($catalogue['noms'][$cle]).') : '.implode(', ', $choix);
        }

        return "Tu composes l'avatar dessiné d'un joueur à partir de son portrait. Pour chaque réglage, choisis la valeur "
            ."la plus proche de ce que montre la photo, uniquement parmi les identifiants proposés :\n".implode("\n", $lignes)
            ."\nSi un accessoire n'est pas visible, réponds « aucun ». Réponds seulement par l'objet JSON demandé, sans "
            .'aucune autre description de la personne.';
    }
}
