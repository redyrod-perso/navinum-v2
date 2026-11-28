<?php

namespace App\Service;

/** Image refusée par la médiathèque (format, poids, dimensions) ; le message est affichable tel quel. */
final class MediaRefuse extends \RuntimeException
{
}
