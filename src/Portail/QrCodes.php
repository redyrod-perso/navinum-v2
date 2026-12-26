<?php

namespace App\Portail;

use Endroid\QrCode\Builder\Builder;
use Endroid\QrCode\ErrorCorrectionLevel;
use Endroid\QrCode\Writer\PngWriter;
use Endroid\QrCode\Writer\SvgWriter;

/**
 * QR codes des étapes (#94), à imprimer sur les cartels : ils pointent vers l'adresse permanente de l'étape
 * (`/expositions/{exposition}/{parcours}/{etape}`, #399), qui crée le lancement au moment du scan. Aussi le lien d'invitation
 * d'une partie, montré dans la salle d'attente (#649). Correction d'erreur moyenne : lisible même un peu abîmé.
 */
final class QrCodes
{
    public static function svg(string $adresse, int $taille = 300): string
    {
        return self::construire($adresse, $taille, new SvgWriter())->getString();
    }

    public static function png(string $adresse, int $taille = 600): string
    {
        return self::construire($adresse, $taille, new PngWriter())->getString();
    }

    private static function construire(string $adresse, int $taille, SvgWriter|PngWriter $writer): \Endroid\QrCode\Writer\Result\ResultInterface
    {
        return (new Builder(writer: $writer, data: $adresse, errorCorrectionLevel: ErrorCorrectionLevel::Medium, size: $taille, margin: 12))->build();
    }
}
