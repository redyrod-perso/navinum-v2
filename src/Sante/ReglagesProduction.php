<?php

namespace App\Sante;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Dotenv\Dotenv;

/**
 * Réglages de production vérifiés (#474) : en `prod`, les secrets de signature doivent être propres au serveur, posés
 * dans `.env.prod.local`, et non laissés aux valeurs d'exemple versionnées dans `.env` ou `.env.prod`.
 *
 * Lu par la page Santé de l'admin et par `bin/console app:sante:reglages` (appelée par `bin/deployer`). Les messages
 * ne contiennent jamais de valeur.
 */
final class ReglagesProduction
{
    /** Secrets contrôlés : nom de la variable → usage, pour le message. */
    public const SECRETS = [
        'APP_SECRET' => 'jetons des visiteurs, liens de compte, état OAuth',
        'MERCURE_JWT_SECRET' => 'jetons du temps réel',
        'BADGE_CLE' => 'empreintes des numéros de badges',
    ];
    /** Fichiers versionnés dont les valeurs ne doivent pas servir en production. */
    public const FICHIERS_EXEMPLE = ['.env', '.env.prod'];
    public const LONGUEUR_MINIMALE = 32;

    /**
     * @param array<string, string>|null $valeurs valeurs actuelles des secrets (tests) ; sinon lues dans l'environnement
     */
    public function __construct(
        #[Autowire('%kernel.environment%')] private readonly string $environnement,
        #[Autowire('%kernel.project_dir%')] private readonly string $racine,
        private readonly ?array $valeurs = null,
    ) {
    }

    /** Contrôle actif seulement en production. */
    public function concerne(): bool
    {
        return 'prod' === $this->environnement;
    }

    /**
     * Problèmes trouvés (vide si tout va bien, ou hors production).
     *
     * @return list<string>
     */
    public function problemes(): array
    {
        if (!$this->concerne()) {
            return [];
        }
        $exemples = $this->valeursExemple();
        $problemes = [];
        foreach (self::SECRETS as $nom => $usage) {
            $valeur = $this->valeur($nom);
            if ('' === $valeur) {
                $problemes[] = \sprintf('%s est vide (%s) : le définir dans .env.prod.local.', $nom, $usage);
            } elseif (\in_array($valeur, $exemples[$nom] ?? [], true)) {
                $problemes[] = \sprintf('%s a la valeur d\'exemple d\'un fichier versionné (%s) : en mettre une propre au serveur dans .env.prod.local.', $nom, $usage);
            } elseif (\strlen($valeur) < self::LONGUEUR_MINIMALE) {
                $problemes[] = \sprintf('%s est trop court (%d caractères au moins) : en générer un avec « openssl rand -hex 32 ».', $nom, self::LONGUEUR_MINIMALE);
            }
        }

        return $problemes;
    }

    private function valeur(string $nom): string
    {
        if (null !== $this->valeurs) {
            return (string) ($this->valeurs[$nom] ?? '');
        }
        $valeur = $_SERVER[$nom] ?? $_ENV[$nom] ?? getenv($nom);

        return \is_string($valeur) ? $valeur : '';
    }

    /** @return array<string, list<string>> valeurs de chaque secret dans les fichiers versionnés */
    private function valeursExemple(): array
    {
        $exemples = [];
        $dotenv = new Dotenv();
        foreach (self::FICHIERS_EXEMPLE as $fichier) {
            $chemin = $this->racine.'/'.$fichier;
            if (!is_file($chemin)) {
                continue;
            }
            try {
                $valeurs = $dotenv->parse((string) file_get_contents($chemin), $chemin);
            } catch (\Throwable) {
                continue;
            }
            foreach (array_keys(self::SECRETS) as $nom) {
                if (isset($valeurs[$nom]) && '' !== $valeurs[$nom]) {
                    $exemples[$nom][] = $valeurs[$nom];
                }
            }
        }

        return $exemples;
    }
}
