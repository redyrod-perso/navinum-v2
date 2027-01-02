<?php

namespace App\Form;

use App\Entity\Exposition;
use App\Entity\Organisateur;
use App\Portail\Cartes;
use Doctrine\ORM\EntityRepository;
use App\Entity\Parcours;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\IntegerType;
use Symfony\Component\Form\Extension\Core\Type\NumberType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraints\Length;
use Symfony\Component\Validator\Constraints\NotBlank;
use Symfony\Component\Validator\Constraints\PositiveOrZero;

class ParcoursType extends AbstractType
{
    public function __construct(private readonly Cartes $cartes)
    {
    }

    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('libelle', TextType::class, [
                'empty_data' => '', // champ vidé : message de validation, jamais d'erreur 500
                'label' => 'Libellé',
                'attr' => [
                    'class' => 'form-control',
                    'placeholder' => 'Nom du parcours'
                ],
                'constraints' => [
                    new NotBlank(message: 'Le libellé est obligatoire'),
                    new Length(max: 255, maxMessage: 'Le libellé ne peut dépasser 255 caractères')
                ]
            ])
            ->add('slug', TextType::class, [
                'label' => 'Adresse dans le portail',
                'required' => false,
                'help' => 'Minuscules sans accent, chiffres et tirets (ex. « parcours-famille »). Vide : calculée depuis le libellé. Changer le libellé ne la change pas ; si vous la changez, les liens partagés et les QR codes déjà imprimés mènent à la nouvelle.',
                'attr' => ['class' => 'form-control', 'maxlength' => 80, 'pattern' => '[a-z0-9]+(-[a-z0-9]+)*'],
            ])
            ->add('ordre', IntegerType::class, [
                'label' => 'Ordre',
                'required' => false,
                'attr' => [
                    'class' => 'form-control',
                    'placeholder' => 'Position dans la liste (optionnel)',
                    'min' => 0
                ],
                'constraints' => [
                    new PositiveOrZero(message: 'L\'ordre doit être un nombre positif')
                ],
                'help' => 'Laissez vide pour ajouter à la fin'
            ])
            ->add('successif', ChoiceType::class, [
                'label' => 'Ordre de jeu',
                'choices' => ['Libre : tous les jeux sont ouverts' => false, 'Un jeu après l\'autre : un jeu s\'ouvre quand le précédent est fini' => true],
                'expanded' => true,
                'help' => 'Un jeu, ou un de ses niveaux ou missions, fini une fois suffit pour ouvrir le suivant. Le visiteur a besoin d\'un pseudo ou d\'un compte. Un QR code du milieu montre le jeu, et dit lequel finir d\'abord. Un écran du musée réglé sur un jeu l\'ouvre toujours.',
            ])
            ->add('latitude', NumberType::class, [
                'label' => 'Latitude',
                'required' => false,
                'html5' => true,
                'scale' => 6,
                'invalid_message' => 'La latitude est un nombre de -90 à 90.',
                'attr' => ['min' => -90, 'max' => 90, 'step' => 'any', 'placeholder' => '48.8566'],
                'help' => 'Pour une exposition montrée sur une carte. Plus simple : touchez la carte sur la page du parcours.',
            ])
            ->add('longitude', NumberType::class, [
                'label' => 'Longitude',
                'required' => false,
                'html5' => true,
                'scale' => 6,
                'invalid_message' => 'La longitude est un nombre de -180 à 180.',
                'attr' => ['min' => -180, 'max' => 180, 'step' => 'any', 'placeholder' => '2.3522'],
            ])
            ->add('phrase', TextType::class, [
                'label' => 'Phrase sous le nom du lieu',
                'required' => false,
                'attr' => ['maxlength' => 120],
                'help' => 'Une phrase courte, montrée sur la carte. 120 caractères au plus.',
            ])
            ->add('repere', ChoiceType::class, [
                'choices' => array_flip($this->cartes->reperes()),
                'label' => 'Repère sur la carte',
                'required' => false,
                'placeholder' => 'Des maisons',
            ])
            ->add('expositions', EntityType::class, [
                'class' => Exposition::class,
                // Un organisateur ne voit que ses expositions ; sans organisateur, aucune. Seul l'admin voit tout.
                'query_builder' => static function (EntityRepository $repo) use ($options) {
                    $qb = $repo->createQueryBuilder('x')->orderBy('x.libelle', \SortDirection::Ascending);
                    if (!$options['restreint']) {
                        return $qb;
                    }
                    $org = $options['organisateur'];
                    if (null === $org) {
                        return $qb->andWhere('1 = 0');
                    }

                    return $qb->andWhere('x.organisateurEditeur = :org OR x.organisateurDiffuseur = :org')
                        ->setParameter('org', $org->getId(), 'uuid');
                },
                'choice_label' => 'libelle',
                'multiple' => true,
                'expanded' => false,
                'label' => 'Expositions',
                'required' => false,
                'attr' => [
                    'class' => 'form-control select2',
                    'data-placeholder' => 'Sélectionner des expositions'
                ],
                'by_reference' => false,
                'help' => 'Sélectionnez les expositions où ce parcours sera proposé'
            ]);
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Parcours::class,
            'organisateur' => null,
            // Restreint par défaut : seul un admin passe `restreint: false` pour voir toutes les expositions
            'restreint' => true,
        ]);
        $resolver->setAllowedTypes('organisateur', ['null', Organisateur::class]);
        $resolver->setAllowedTypes('restreint', 'bool');
    }

    public function getBlockPrefix(): string
    {
        return 'app_parcours';
    }
}
