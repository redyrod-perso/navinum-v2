<?php

namespace App\Form;

use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\CollectionType;
use Symfony\Component\Form\Extension\Core\Type\FormType;
use Symfony\Component\Form\Extension\Core\Type\RangeType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/**
 * Scène du portail d'une exposition ou d'une étape (#604). Valeurs : `App\Portail\SaisieDeScene` ; contrôles et messages
 * d'erreur : `App\Portail\Scenes`, reportés sur chaque champ par le contrôleur. Rendu : `admin/scene/_formulaire.html.twig`.
 */
final class SceneType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $curseur = static fn (string $libelle, int|float $min, int|float $max, int|float $pas): array => [
            'label' => $libelle, 'required' => false, 'attr' => ['min' => $min, 'max' => $max, 'step' => $pas],
        ];
        $sol = $builder->create('sol', FormType::class, ['label' => 'Sol'])
            // Les contrôles de l'adresse sont ceux de Scenes : un seul message par champ
            ->add('image', ImageMediaType::class, ['label' => 'Image posée au sol', 'constraints' => [], 'attr' => ['placeholder' => '/medias/…']])
            ->add('zoom', RangeType::class, $curseur('Zoom', 1, SaisieDeScene::ZOOM_MAX, SaisieDeScene::PAS_ZOOM))
            ->add('x', RangeType::class, $curseur('Gauche ↔ droite', 0, 100, SaisieDeScene::PAS_PLACE))
            ->add('y', RangeType::class, $curseur('Haut ↔ bas', 0, 100, SaisieDeScene::PAS_PLACE));
        $builder
            ->add('mode', ChoiceType::class, [
                'label' => 'Scène',
                'expanded' => true,
                'choices' => ['Automatique' => SaisieDeScene::AUTOMATIQUE, 'Composée' => SaisieDeScene::COMPOSEE],
            ])
            ->add($sol)
            ->add('forme', ChoiceType::class, [
                'label' => 'Forme',
                'expanded' => true,
                'choices' => array_combine(array_map(ucfirst(...), Scenes::FORMES), Scenes::FORMES),
            ])
            ->add('couleur', TextType::class, [
                'label' => 'Couleur de l\'anneau',
                'required' => false,
                'attr' => ['maxlength' => 7, 'placeholder' => 'celle du thème'],
            ])
            ->add('objets', CollectionType::class, [
                'label' => 'Objets',
                'entry_type' => ObjetDeSceneType::class,
                'allow_add' => true,
                'allow_delete' => true,
                'error_bubbling' => false,
                'prototype_data' => ['image' => null, 'taille' => 1, 'animation' => Scenes::ANIMATIONS[0]],
            ])
        ;
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults(['data_class' => null]);
    }

    public function getBlockPrefix(): string
    {
        return 'scene';
    }
}
