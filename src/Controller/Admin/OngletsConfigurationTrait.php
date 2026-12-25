<?php

namespace App\Controller\Admin;

use App\Entity\Interactif;
use App\Service\ConfigSchema;
use App\Service\FormulaireConfiguration;
use App\Service\OngletsConfiguration;
use App\Service\TextesConfiguration;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Variables de la page de configuration en onglets (#410), communes à la configuration d'un interactif et à celle
 * d'une étape : onglets avec leur schéma, onglet ouvert (`?onglet=`), valeurs reprises, erreurs par onglet, index de
 * la recherche et import / export du JSON (#465). Onglet « Éditeur du jeu » si le manifeste en déclare un (#411), aperçu
 * du jeu à côté du formulaire (#580). Le contrôleur fournit `$this->medias` (MediasConfiguration), `$this->editeurs`
 * (EditeurInteractif) et `$this->apercus` (ApercuInteractif).
 */
trait OngletsConfigurationTrait
{
    /** Taille maximale d'un fichier de configuration importé (#465). */
    private const IMPORT_MAX = 1024 * 1024;

    /**
     * @param array<string, list<string>> $parOnglet erreurs du serveur rangées par onglet
     * @param array                       $config    configuration affichée (index de la recherche, #465 ; images livrées déjà choisies, #631)
     *
     * @return array<string, mixed>
     */
    private function vueOnglets(Request $request, ?array $schema, Interactif $interactif, array $base, array $parOnglet, array $config = []): array
    {
        if (null === $schema) {
            return ['schema' => null, 'onglets' => [], 'onglet' => null, 'base' => null, 'erreurs_onglets' => [], 'index' => [], 'secrets' => false, 'images' => null, 'editeur' => null, 'apercu' => null, 'textes' => null, 'libre' => true];
        }
        // Schéma du formulaire : réglages communs ajoutés, images livrées (#183) et médiathèque (#148), indications
        // d'affichage `x-navinum.ui` des champs (#465)
        $complet = FormulaireConfiguration::schemaFormulaire($this->medias->schemaEditeur(OngletsConfiguration::schemaComplet($schema), $interactif, $config));
        $onglets = array_map(static fn (array $o): array => $o + ['schema' => OngletsConfiguration::schemaOnglet($complet, $o)], OngletsConfiguration::onglets($schema));
        $editeur = $this->editeurs->vue($interactif, $schema, $request->getSchemeAndHttpHost());
        $ids = array_column($onglets, 'id');
        if (null !== $editeur) {
            $ids[] = 'editeur';
            // Ce que lit l'éditeur (`api.editeur.lire`) : schéma complet tel que déclaré, erreurs du serveur
            $editeur += ['schema' => OngletsConfiguration::schemaComplet($schema), 'erreurs' => array_values(array_merge(...array_values($parOnglet)))];
        }

        return [
            'schema' => $complet,
            'onglets' => $onglets,
            'onglet' => OngletsConfiguration::ongletOuvert(array_map(static fn (string $id) => ['id' => $id], $ids), $request->query->get('onglet')),
            'base' => (object) $base,
            'erreurs_onglets' => $parOnglet,
            'index' => FormulaireConfiguration::index($complet, $onglets, $config),
            'secrets' => FormulaireConfiguration::aDesSecrets($complet),
            'images' => $this->medias->adresseDossier($interactif), // aperçu des images livrées
            'editeur' => $editeur,
            'apercu' => $this->apercus->vue($interactif, $schema, $request->getSchemeAndHttpHost()), // page du jeu à côté du formulaire (#580)
            'textes' => TextesConfiguration::present($schema) ? ['medias' => $this->medias->pourLesTextes()] : null, // éditeur des textes mis en forme (#580)
            'libre' => ConfigSchema::champsLibres(OngletsConfiguration::schemaDesChamps($schema)), // champs hors schéma acceptés (#567)
        ];
    }

    /**
     * La configuration enregistrée, telle que l'éditeur la montre (#567) : sans les champs que le schéma ne connaît
     * pas (le plus souvent retirés du manifeste depuis), et leurs noms pour prévenir. L'enregistrement suivant les
     * supprime ; les garder ferait refuser chaque enregistrement jusqu'à ce que le musée corrige le JSON à la main.
     *
     * @return array{0: array, 1: list<string>}
     */
    private function sansAnciensReglages(?array $schema, array $config): array
    {
        if (null === $schema) {
            return [$config, []];
        }
        $connus = OngletsConfiguration::schemaDesChamps($schema);

        return [ConfigSchema::sansChampsInconnus($connus, $config), array_column(ConfigSchema::champsInconnusLisibles($connus, $config), 'libelle')];
    }

    /**
     * Le JSON soumis : le fichier importé (« Importer », #465) s'il y en a un, sinon la configuration composée par les
     * onglets. Un fichier illisible ou trop lourd ajoute une erreur à `$errors` (rien n'est alors enregistré).
     *
     * @param list<string> $errors
     */
    private function configSoumise(Request $request, array &$errors): string
    {
        if (!$request->request->has('importer')) {
            return (string) $request->request->get('config', '');
        }
        $fichier = $request->files->get('fichier');
        if (!$fichier instanceof UploadedFile || !$fichier->isValid()) {
            $errors[] = 'Import : choisissez un fichier JSON.';

            return '';
        }
        if ($fichier->getSize() > self::IMPORT_MAX) {
            $errors[] = \sprintf('Import : le fichier dépasse %d Ko.', intdiv(self::IMPORT_MAX, 1024));

            return '';
        }

        return (string) file_get_contents($fichier->getPathname());
    }

    /**
     * Réponse de l'export JSON (#465) : la configuration en pièce jointe, secrets masqués « ••• » si `$secrets` est
     * faux. Jamais mise en cache.
     */
    private function exportJson(array $config, ?array $schema, bool $secrets, string $nom): Response
    {
        if (null !== $schema && !$secrets) {
            $config = FormulaireConfiguration::masquerSecrets(OngletsConfiguration::schemaComplet($schema), $config);
        }
        $reponse = new JsonResponse((object) $config);
        $reponse->setEncodingOptions(\JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        $fichier = 'configuration-'.(new AsciiSlugger('fr'))->slug($nom)->lower()->truncate(80)->toString().'.json';
        $reponse->headers->set('Content-Disposition', HeaderUtils::makeDisposition(HeaderUtils::DISPOSITION_ATTACHMENT, $fichier));
        $reponse->headers->set('Cache-Control', 'no-store, private');
        $reponse->headers->set('X-Content-Type-Options', 'nosniff');

        return $reponse;
    }
}
