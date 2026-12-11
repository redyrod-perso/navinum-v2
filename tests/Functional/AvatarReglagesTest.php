<?php

namespace App\Tests\Functional;

use App\Entity\Visiteur;
use App\Service\AvatarReglages;
use App\Service\CompteRefuse;
use App\Service\DonneesPersonnelles;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * Avatar dessiné (#404, partie 1) : réglages du visiteur (JSON versionné, valeurs du catalogue partagé avec la
 * librairie seulement), exposés au joueur et aux jeux, exportés et effacés avec le compte.
 */
class AvatarReglagesTest extends WebTestCase
{
    private const REGLAGES = ['v' => 1, 'visage' => 'rond', 'peau' => 'brune', 'coupe' => 'boucles', 'cheveux' => 'roux', 'yeux' => 'rieurs',
        'bouche' => 'rire', 'accessoire' => 'lunettes', 'tenue' => 'vert', 'fond' => 'menthe'];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    public function testUnInviteRegleSonAvatarQueLesJeuxRecoivent(): void
    {
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa'])['body'];
        $this->assertNull($invite['visiteur']['avatarReglages'], 'rien de personnalisé : l\'avatar de la galerie reste affiché');

        $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['avatarReglages' => self::REGLAGES], $invite['token']);
        $this->assertSame(200, $r['status']);
        $this->assertSame(self::REGLAGES, $r['body']['avatarReglages']);
        $this->assertSame(self::REGLAGES, $this->json('GET', '/api/visiteur/moi/profil', [], $invite['token'])['body']['avatarReglages']);
        // Données du joueur (connexion, reprise, lancement) : les jeux le dessinent
        $this->assertSame(self::REGLAGES, $this->json('GET', '/api/visiteur/moi', [], $invite['token'])['body']['visiteur']['avatarReglages']);

        // null : retiré
        $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['avatarReglages' => null], $invite['token']);
        $this->assertNull($r['body']['avatarReglages']);
    }

    public function testValeursConnuesSeulement(): void
    {
        $jeton = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body']['token'];
        $this->json('PATCH', '/api/visiteur/moi/profil', ['avatarReglages' => self::REGLAGES], $jeton);
        $mauvais = [
            'valeur inconnue' => ['coupe' => 'iroquoise'] + self::REGLAGES,
            'couleur libre' => ['peau' => '#ff00ff'] + self::REGLAGES,
            'réglage manquant' => array_diff_key(self::REGLAGES, ['fond' => 1]),
            'réglage en trop' => self::REGLAGES + ['image' => 'https://exemple.test/a.png'],
            'version inconnue' => ['v' => 2] + self::REGLAGES,
            'sans version' => array_diff_key(self::REGLAGES, ['v' => 1]),
            'liste' => array_values(self::REGLAGES),
            'texte' => 'rond',
            'nombre au lieu d\'un texte' => ['visage' => 1] + self::REGLAGES,
        ];
        foreach ($mauvais as $cas => $reglages) {
            $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['avatarReglages' => $reglages], $jeton);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code'] ?? null], $cas);
        }
        $this->assertSame(self::REGLAGES, $this->json('GET', '/api/visiteur/moi/profil', [], $jeton)['body']['avatarReglages'], 'inchangés');
    }

    public function testCatalogue(): void
    {
        $catalogue = AvatarReglages::catalogue();
        // Première série de pièces (maquette validée par le porteur)
        $nombres = array_map('count', AvatarReglages::valeurs());
        $this->assertSame(['visage' => 4, 'peau' => 6, 'coupe' => 8, 'cheveux' => 8, 'yeux' => 4, 'bouche' => 4, 'accessoire' => 6, 'tenue' => 6, 'fond' => 6], $nombres);
        $this->assertSame($catalogue['defaut'], AvatarReglages::valider($catalogue['defaut']));
        $this->assertCount(6, $catalogue['modeles'], 'six modèles de départ');
        foreach ($catalogue['modeles'] as $nom => $modele) {
            $this->assertSame($modele, AvatarReglages::valider($modele), "modèle $nom");
        }
        foreach ($catalogue['couleurs'] as $cle => $couleurs) {
            foreach ($couleurs as $id => [$libelle, $hex]) {
                $this->assertMatchesRegularExpression('/^#[0-9a-f]{6}$/', $hex, "$cle.$id");
                $this->assertNotSame('', $libelle);
            }
        }
        $this->expectException(CompteRefuse::class);
        AvatarReglages::valider(['v' => 1]);
    }

    public function testReglagesDevenusInconnusNonRendusEtRgpd(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Ana'])['body'];
        $visiteur = $em->getRepository(Visiteur::class)->find(Uuid::fromString($invite['visiteur']['id']));

        // Enregistrés avant un changement du catalogue (pièce retirée) : pas rendus, l'avatar de la galerie s'affiche
        $visiteur->setAvatarReglages(['coupe' => 'retiree'] + self::REGLAGES);
        $em->flush();
        $this->assertNull($this->json('GET', '/api/visiteur/moi/profil', [], $invite['token'])['body']['avatarReglages']);

        // Après une requête, le gestionnaire d'entités du conteneur est réinitialisé : visiteur relu
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->getRepository(Visiteur::class)->find($visiteur->getId());
        $visiteur->setAvatarReglages(self::REGLAGES);
        $em->flush();
        $donnees = static::getContainer()->get(DonneesPersonnelles::class);
        $this->assertSame(self::REGLAGES, $donnees->exporter($visiteur)['profil']['avatarReglages'], 'export');
        $donnees->supprimer($visiteur);
        $em->clear();
        $this->assertNull($em->getRepository(Visiteur::class)->find($visiteur->getId())->getAvatarReglages(), 'effacés avec le compte');
    }
}
