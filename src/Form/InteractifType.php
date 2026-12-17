<?php

namespace App\Form;

use App\Entity\Interactif;
use App\Service\ConfigSchema;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\DateType;
use Symfony\Component\Form\Extension\Core\Type\IntegerType;
use Symfony\Component\Form\Extension\Core\Type\TextareaType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraints\Callback;
use Symfony\Component\Validator\Constraints\Url;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

class InteractifType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('libelle', TextType::class, [
                'empty_data' => '', // champ vidé : message de validation, jamais d'erreur 500
                'label' => 'Libellé',
                'required' => true,
            ])
            ->add('synopsis', TextareaType::class, [
                'label' => 'Synopsis',
                'required' => false,
                'attr' => ['rows' => 5],
            ])
            ->add('description', TextareaType::class, [
                'label' => 'Description',
                'required' => false,
                'attr' => ['rows' => 8],
            ])
            ->add('logo', ImageMediaType::class, [
                'label' => 'Logo',
                'required' => false,
            ])
            ->add('categorie', TextType::class, [
                'label' => 'Catégorie',
                'required' => false,
            ])
            ->add('version', TextType::class, [
                'label' => 'Version',
                'required' => false,
            ])
            ->add('editeur', TextType::class, [
                'label' => 'Editeur',
                'required' => false,
            ])
            ->add('publics', TextType::class, [
                'label' => 'Publics',
                'required' => false,
                'help' => 'séparer les types de public par un point-virgule (enfants;adultes;adolescents)',
            ])
            ->add('markets', TextType::class, [
                'label' => 'Markets',
                'required' => false,
                'help' => 'séparer les markets par un point-virgule (ios;android;windows)',
            ])
            ->add('url_market_ios', TextType::class, [
                'label' => 'URL iOS AppStore',
                'required' => false,
            ])
            ->add('url_market_android', TextType::class, [
                'label' => 'URL Android Google Store',
                'required' => false,
            ])
            ->add('url_market_windows', TextType::class, [
                'label' => 'URL Windows Phone',
                'required' => false,
            ])
            ->add('langues', TextType::class, [
                'label' => 'Langues',
                'required' => false,
                'help' => 'séparer les langues par un point-virgule (fr;en)',
            ])
            ->add('image1', ImageMediaType::class, [
                'label' => 'Image 1',
                'required' => false,
            ])
            ->add('image2', ImageMediaType::class, [
                'label' => 'Image 2',
                'required' => false,
            ])
            ->add('image3', ImageMediaType::class, [
                'label' => 'Image 3',
                'required' => false,
            ])
            ->add('date_diff', DateType::class, [
                'label' => 'Date de mise en production',
                'widget' => 'single_text',
                'required' => false,
            ])
            ->add('emplacement', ChoiceType::class, [
                'label' => 'Emplacement',
                'expanded' => true,
                'choices' => [
                    'Hébergé par Navinum (dossier public/interactifs/<identifiant>/)' => Interactif::EMPLACEMENT_NAVINUM,
                    'Adresse externe' => Interactif::EMPLACEMENT_EXTERNE,
                ],
                'help' => 'Sert à construire le lien de lancement (?nv=…).',
            ])
            ->add('point_entree', TextType::class, [
                'label' => 'Page d\'entrée (hébergé)',
                'required' => false,
                'attr' => ['placeholder' => 'index.html'],
                'help' => 'Relative au dossier de l\'interactif ; index.html par défaut.',
                'constraints' => [new Callback(static function (?string $value, ExecutionContextInterface $context): void {
                    if (!Interactif::pointEntreeValide(null === $value ? null : ltrim(trim($value), '/'))) {
                        $context->addViolation('Chemin relatif au dossier de l\'interactif, sans « .. » ni adresse complète.');
                    }
                })],
            ])
            ->add('url_fichier_interactif', TextType::class, [
                'label' => 'Adresse externe',
                'required' => false,
                'help' => 'Adresse ouverte avec le jeton ?nv=… quand l\'interactif n\'est pas hébergé par Navinum (ex. https://jeu.exemple.org/).',
                'constraints' => [new Url(message: 'Adresse complète en http:// ou https:// attendue.', protocols: ['http', 'https'], requireTld: false)],
            ])
            ->add('variable', TextareaType::class, [
                'label' => 'Configuration (JSON Schema)',
                'required' => false,
                'attr' => ['rows' => 16, 'class' => 'font-monospace', 'spellcheck' => 'false'],
                'help' => 'Réglages déclarés par l\'interactif : un JSON Schema dont les « default » forment la config initiale. Le formulaire de configuration de chaque parcours est généré à partir de ce schéma.',
                'constraints' => [new Callback(static function (?string $value, ExecutionContextInterface $context): void {
                    if (null === $value || '' === trim($value)) {
                        return;
                    }
                    $schema = json_decode($value, true);
                    if (\JSON_ERROR_NONE !== json_last_error()) {
                        $context->addViolation('JSON invalide : '.json_last_error_msg());

                        return;
                    }
                    // Même validation que l'import d'un manifeste (#226)
                    foreach (ConfigSchema::erreursDuSchema($schema) as $erreur) {
                        $context->addViolation($erreur);
                    }
                })],
            ])
            ->add('score', TextareaType::class, [
                'label' => 'Score',
                'required' => false,
                'attr' => ['rows' => 3],
            ])
            ->add('explications_resultats', TextareaType::class, [
                'label' => 'Explications résultats',
                'required' => false,
                'attr' => ['rows' => 5],
            ])
            ->add('source_type', ChoiceType::class, [
                'label' => 'Source',
                'required' => false,
                'choices' => [
                    'HTML5' => 'html5',
                    'Native' => 'native',
                    'Web' => 'web',
                ],
                'placeholder' => 'Choisir un type',
            ])
            ->add('url_pierre_de_rosette', TextType::class, [
                'label' => 'URL pierre de rosette',
                'required' => false,
            ])
            ->add('url_illustration', TextType::class, [
                'label' => 'URL illustration',
                'required' => false,
            ])
            ->add('url_scheme', TextType::class, [
                'label' => 'URL Scheme',
                'required' => false,
            ])
            ->add('is_visiteur_needed', CheckboxType::class, [
                'label' => 'Données visiteur nécessaire',
                'required' => false,
            ])
            ->add('is_parcours_needed', CheckboxType::class, [
                'label' => 'Données parcours nécessaire',
                'required' => false,
            ])
            ->add('is_logvisite_needed', CheckboxType::class, [
                'label' => 'Données log_visite simple nécessaire',
                'required' => false,
            ])
            ->add('is_logvisite_verbose_needed', CheckboxType::class, [
                'label' => 'Données log_visite complet nécessaire',
                'required' => false,
            ])
            ->add('url_interactif_type', IntegerType::class, [
                'label' => 'Log_visite : choix des interactifs',
                'required' => false,
            ])
            ->add('url_interactif_choice', TextType::class, [
                'label' => ' ',
                'required' => false,
            ])
            ->add('url_visiteur_type', IntegerType::class, [
                'label' => 'Log_visite : choix des profils visiteur',
                'required' => false,
            ])
            ->add('url_start_at', IntegerType::class, [
                'label' => 'Log_visite : date de début de log',
                'required' => false,
            ])
            ->add('url_start_at_type', TextType::class, [
                'label' => ' ',
                'required' => false,
            ])
            ->add('url_end_at', IntegerType::class, [
                'label' => 'Log_visite : date de fin de log',
                'required' => false,
            ])
            ->add('url_end_at_type', TextType::class, [
                'label' => ' ',
                'required' => false,
            ])
            ->add('refresh_deploiement', CheckboxType::class, [
                'label' => 'Déploiement à générer',
                'required' => false,
            ])
            ->add('is_tosync', CheckboxType::class, [
                'label' => 'A synchroniser',
                'required' => false,
            ])
        ;
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Interactif::class,
        ]);
    }
}

