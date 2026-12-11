<?php

namespace App\Avatar;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Exclude;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Analyse par Cloudflare Workers AI (#405) : modèle de vision appelé avec une consigne fixe et une réponse en JSON
 * contrainte par un schéma ; en cas d'échec (réseau, erreur, réponse illisible), le modèle suivant de la liste.
 *
 * Rien de l'image ni de la réponse n'est journalisé : seulement le modèle et la nature de l'échec.
 *
 * Créé par `AnalyseurPortraitFabrique` (jamais autoconfiguré : ses réglages viennent de l'environnement).
 */
#[Exclude]
final class AnalyseurPortraitCloudflare implements AnalyseurPortrait
{
    public const ADRESSE = 'https://api.cloudflare.com/client/v4/accounts/%s/ai/run/%s';
    /** Délai d'un appel (le joueur attend) */
    public const DELAI = 15;

    /** @param list<string> $modeles premier modèle, puis les secours */
    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly LoggerInterface $logger,
        private readonly string $compte,
        #[\SensitiveParameter] private readonly string $jeton,
        private readonly array $modeles,
    ) {
    }

    public function disponible(): bool
    {
        return true;
    }

    public function analyser(string $image, string $type, array $schema, string $consigne): array
    {
        $corps = [
            'messages' => [
                ['role' => 'system', 'content' => $consigne],
                ['role' => 'user', 'content' => [
                    ['type' => 'text', 'text' => 'Portrait à analyser.'],
                    ['type' => 'image_url', 'image_url' => ['url' => 'data:'.$type.';base64,'.base64_encode($image)]],
                ]],
            ],
            'response_format' => ['type' => 'json_schema', 'json_schema' => $schema],
            'max_tokens' => 200,
            'temperature' => 0,
        ];
        foreach ($this->modeles as $modele) {
            try {
                $reponse = $this->http->request('POST', \sprintf(self::ADRESSE, rawurlencode($this->compte), $modele), [
                    'auth_bearer' => $this->jeton,
                    'json' => $corps,
                    'timeout' => self::DELAI,
                    'max_duration' => self::DELAI,
                ]);
                $statut = $reponse->getStatusCode();
                if (200 !== $statut) {
                    $this->logger->warning('Analyse de portrait : réponse en erreur', ['modele' => $modele, 'statut' => $statut]);
                    continue;
                }
                $proposition = self::proposition($reponse->toArray(false));
                if (null !== $proposition) {
                    return $proposition;
                }
                $this->logger->warning('Analyse de portrait : réponse illisible', ['modele' => $modele]);
            } catch (ExceptionInterface $e) {
                $this->logger->warning('Analyse de portrait : appel en échec', ['modele' => $modele, 'erreur' => $e::class]);
            }
        }

        throw new AnalyseImpossible('Aucun modèle n\'a pu analyser le portrait.');
    }

    /**
     * Réglages lus dans la réponse de Workers AI (`result.response`, objet ou texte JSON), sinon null.
     *
     * @param array<string, mixed> $donnees
     *
     * @return array<string, mixed>|null
     */
    public static function proposition(array $donnees): ?array
    {
        $reponse = $donnees['result']['response'] ?? null;
        if (\is_string($reponse)) {
            // Certains modèles entourent le JSON d'un bloc de code
            $texte = trim(preg_replace('/^```(?:json)?\s*|\s*```$/', '', trim($reponse)) ?? '');
            try {
                $reponse = json_decode($texte, true, 4, \JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                return null;
            }
        }

        return \is_array($reponse) && !array_is_list($reponse) ? $reponse : null;
    }
}
