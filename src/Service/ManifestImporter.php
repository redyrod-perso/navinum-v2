<?php

namespace App\Service;

use App\Entity\Interactif;
use App\Entity\Medaille;
use App\Gamification\RulesSchema;
use App\Repository\InteractifRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Enregistre un interactif à partir de son manifeste `navinum.json`.
 *
 * Format attendu :
 * {
 *   "id": "01a1ff1a-…",                // UUID de l'interactif, le même dans tous les environnements (#116)
 *   "libelle": "Chasse aux indices", "version": "1.0.0", "editeur": "…", "description": "…",
 *   "source_type": "html5",
 *   "pointEntree": "index.html",       // interactif hébergé : public/interactifs/<id>/<pointEntree>
 *   "url": "https://jeu.exemple.org/", // OU interactif externe : adresse de lancement
 *   "events": [{"type": "jeu.termine", "description": "…"}],
 *   "configSchema": { JSON Schema avec valeurs default },
 *   "gamification": {
 *     "regles": { "xp": […], "medailles": […] },            // règles par défaut (voir RulesSchema)
 *     "medailles": [{ "libelle": "Sans faute", "description": "…", "condition": "…", "unique": true }]
 *   }
 * }
 * L'interactif est retrouvé par son `id` (créé avec cet identifiant s'il n'existe pas), ou à défaut par son libellé.
 * Emplacement : `url` → externe ; sinon, avec un `id` → hébergé par Navinum dans le dossier de son identifiant.
 *
 * Règles de gamification : jamais d'écrasement des réglages de l'admin. Un interactif sans règles reçoit celles
 * du manifeste ; un interactif qui en a déjà reçoit **seulement les clés absentes** (ex. une nouvelle règle
 * `scoreSession` apportée par une nouvelle version du manifeste). Une clé présente, même vide, est conservée.
 */
final class ManifestImporter
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly InteractifRepository $interactifs,
    ) {
    }

    /**
     * @param bool $simulation true : rien n'est enregistré, seul le rapport est calculé (`--dry-run`)
     *
     * @return array{0: ?Interactif, 1: bool, 2: array{libelle: string, reglesAjoutees: list<string>, medaillesCreees: list<string>}}
     *         l'interactif (null en simulation d'une création), true s'il est (ou serait) créé, et le rapport
     *
     * @throws \InvalidArgumentException si le manifeste est invalide
     */
    public function import(string $json, ?Interactif $target = null, bool $simulation = false): array
    {
        $manifest = json_decode($json, true);
        if (!\is_array($manifest)) {
            throw new \InvalidArgumentException('Le manifeste n\'est pas un JSON valide : '.json_last_error_msg());
        }
        $libelle = trim((string) ($manifest['libelle'] ?? ''));
        if ('' === $libelle) {
            throw new \InvalidArgumentException('Le manifeste doit contenir "libelle".');
        }
        $schema = $manifest['configSchema'] ?? null;
        if (null !== $schema && (!\is_array($schema) || !ConfigSchema::isSchema($schema))) {
            throw new \InvalidArgumentException('"configSchema" doit être un JSON Schema (objet avec "type": "object").');
        }
        if (\is_array($schema) && [] !== ($erreursSecrets = ConfigSchema::erreursSecrets($schema))) {
            throw new \InvalidArgumentException(implode(' ; ', $erreursSecrets));
        }

        $gamification = $manifest['gamification'] ?? null;
        if (null !== $gamification) {
            if (!\is_array($gamification)) {
                throw new \InvalidArgumentException('"gamification" doit être un objet { regles, medailles }.');
            }
            $errors = RulesSchema::validate($gamification['regles'] ?? ['xp' => [], 'medailles' => []]);
            if ([] !== $errors) {
                throw new \InvalidArgumentException('Règles de gamification invalides : '.implode(' ; ', $errors));
            }
        }

        $id = $manifest['id'] ?? null;
        if (null !== $id && (!\is_string($id) || !Uuid::isValid($id))) {
            throw new \InvalidArgumentException('"id" doit être un UUID (identifiant de l\'interactif).');
        }
        $id = null === $id ? null : Uuid::fromString($id);
        $url = isset($manifest['url']) && \is_string($manifest['url']) && '' !== trim($manifest['url']) ? trim($manifest['url']) : null;
        $pointEntree = $manifest['pointEntree'] ?? null;
        if (null !== $pointEntree && (!\is_string($pointEntree) || !Interactif::pointEntreeValide(ltrim(trim($pointEntree), '/')))) {
            throw new \InvalidArgumentException('"pointEntree" doit être un chemin relatif au dossier de l\'interactif (ex. index.html).');
        }

        $interactif = $target ?? (null !== $id ? $this->interactifs->find($id) : null) ?? $this->interactifs->findOneBy(['libelle' => $libelle]);
        if (null !== $interactif && null !== $id && !$interactif->getId()->equals($id)) {
            throw new \InvalidArgumentException(\sprintf('L\'interactif « %s » existe déjà avec un autre identifiant (%s) que celui du manifeste (%s).',
                $libelle, $interactif->getId()->toRfc4122(), $id->toRfc4122()));
        }
        $created = null === $interactif;

        $regles = null !== $gamification && \is_array($gamification['regles'] ?? null) ? RulesSchema::normalize($gamification['regles']) : null;
        $existantes = $interactif?->getGamification();
        $reglesAjoutees = null === $regles ? [] : (null === $existantes
            ? array_keys($regles)
            : array_values(array_diff(array_keys($regles), array_keys($existantes))));
        $medaillesCreees = [];
        foreach (null !== $gamification ? ($gamification['medailles'] ?? []) : [] as $definition) {
            $nom = \is_array($definition) ? trim((string) ($definition['libelle'] ?? '')) : '';
            if ('' !== $nom && !\in_array($nom, $medaillesCreees, true) && null === $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom])) {
                $medaillesCreees[] = $nom;
            }
        }
        $rapport = ['libelle' => $libelle, 'reglesAjoutees' => $reglesAjoutees, 'medaillesCreees' => $medaillesCreees];
        if ($simulation) {
            return [$interactif, $created, $rapport];
        }

        $interactif ??= new Interactif($id);

        $interactif->setLibelle($libelle);
        foreach (['version' => 'setVersion', 'editeur' => 'setEditeur', 'description' => 'setDescription',
            'synopsis' => 'setSynopsis', 'source_type' => 'setSourceType',
            'logo' => 'setLogo', 'categorie' => 'setCategorie'] as $key => $setter) {
            if (isset($manifest[$key]) && \is_string($manifest[$key])) {
                $interactif->$setter($manifest[$key]);
            }
        }
        if (null !== $url) {
            $interactif->setEmplacement(Interactif::EMPLACEMENT_EXTERNE)->setUrlFichierInteractif($url)->setPointEntree(null);
        } elseif (null !== $id) {
            $interactif->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)->setUrlFichierInteractif(null)->setPointEntree($pointEntree);
        }
        if (null !== $schema) {
            $interactif->setVariable(json_encode($schema, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES));
        }
        if (isset($manifest['events']) && \is_array($manifest['events'])) {
            // Le champ V1 "explications_resultats" décrit comment lire les résultats : on y documente les événements.
            $lines = array_map(
                static fn ($e) => \is_array($e) ? '- '.($e['type'] ?? '?').' : '.($e['description'] ?? '') : '- '.$e,
                $manifest['events'],
            );
            $interactif->setExplicationsResultats("Événements émis :\n".implode("\n", $lines));
        }

        $this->em->persist($interactif);

        if (null !== $gamification) {
            // Règles : celles du manifeste si l'interactif n'en a pas ; sinon seulement les clés absentes
            if (null !== $regles && [] !== $reglesAjoutees) {
                $interactif->setGamification(null === $existantes
                    ? $regles
                    : $existantes + array_intersect_key($regles, array_flip($reglesAjoutees)));
            }
            // Médailles déclarées : créées si absentes (rattachées à l'interactif)
            foreach ($gamification['medailles'] ?? [] as $definition) {
                $nom = \is_array($definition) ? trim((string) ($definition['libelle'] ?? '')) : '';
                if (!\in_array($nom, $medaillesCreees, true)) {
                    continue;
                }
                $medaillesCreees = array_values(array_diff($medaillesCreees, [$nom])); // une seule fois
                $this->em->persist((new Medaille())
                    ->setLibelle($nom)
                    ->setDescription(isset($definition['description']) ? (string) $definition['description'] : null)
                    ->setConditionObtention(isset($definition['condition']) ? (string) $definition['condition'] : null)
                    ->setIsUnique((bool) ($definition['unique'] ?? true))
                    ->setInteractif($interactif));
            }
        }

        $this->em->flush();

        return [$interactif, $created, $rapport];
    }
}
