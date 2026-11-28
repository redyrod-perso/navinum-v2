<?php

namespace App\State\Processor;

use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProcessorInterface;
use App\Entity\RfidGroupe;
use App\TempsReel\TempsReel;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class RfidGroupeProcessor implements ProcessorInterface
{
    /** Topic Mercure (public) des groupes créés. */
    public const TOPIC = 'rfid-groupes';

    public function __construct(
        #[Autowire(service: 'api_platform.doctrine.orm.state.persist_processor')]
        private ProcessorInterface $persistProcessor,
        #[Autowire(service: 'api_platform.doctrine.orm.state.remove_processor')]
        private ProcessorInterface $removeProcessor,
        private TempsReel $tempsReel,
    ) {
    }

    public function process(mixed $data, Operation $operation, array $uriVariables = [], array $context = []): mixed
    {
        $isDelete = $operation->getName() === '_api_/rfid_groupes/{id}{._format}_delete';

        // Persister ou supprimer l'entité
        $result = $isDelete
            ? $this->removeProcessor->process($data, $operation, $uriVariables, $context)
            : $this->persistProcessor->process($data, $operation, $uriVariables, $context);

        // Groupe créé : canal public (la liste des groupes est publique), enveloppe commune (#95), jamais bloquant
        if (!$isDelete && $result instanceof RfidGroupe && $operation->getName() === '_api_/rfid_groupes{._format}_post') {
            $this->tempsReel->publier(self::TOPIC, 'groupe.cree', [
                'groupe' => ['id' => $result->getId()->toRfc4122(), 'nom' => $result->getNom()],
            ], prive: false);
        }

        return $result;
    }
}
