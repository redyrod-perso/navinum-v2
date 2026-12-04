<?php

namespace App\Tests\Unit\Admin;

use App\Admin\Pagination;
use PHPUnit\Framework\TestCase;

/** #227 : numéros de page de l'admin, avec ellipse (null) ; plus jamais un lien par page. */
final class PaginationTest extends TestCase
{
    public function testNumerosAvecEllipse(): void
    {
        $this->assertSame([], Pagination::numeros(1, 1), 'une seule page : pas de pagination');
        $this->assertSame([], Pagination::numeros(1, 0));
        $this->assertSame([1, 2, 3], Pagination::numeros(2, 3));
        $this->assertSame([1, null, 58, 59, 60, 61, 62, null, 125], Pagination::numeros(60, 125));
        $this->assertSame([1, 2, 3, null, 125], Pagination::numeros(1, 125));
        $this->assertSame([1, null, 123, 124, 125], Pagination::numeros(125, 125));
        $this->assertSame([1, 2, 3, 4, 5, 6, 7, null, 125], Pagination::numeros(5, 125), 'un seul numéro manquant (2) : affiché');
        $this->assertSame([1, 2, 3, null, 125], Pagination::numeros(-4, 125), 'page hors bornes : ramenée à la première');
        $this->assertSame([1, null, 123, 124, 125], Pagination::numeros(900, 125));
        $this->assertLessThanOrEqual(9, \count(Pagination::numeros(1868, 3736)), '3 736 pages : 9 éléments au plus');
    }
}
