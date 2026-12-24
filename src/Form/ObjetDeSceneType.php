<?php

namespace App\Form;

use App\Portail\Scenes;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\RangeType;
use Symfony\Component\Form\FormBuilderInterface;

/** Un objet d'une scène du portail (#604), voir `SceneType`. */
final class ObjetDeSceneType extends AbstractType
{
    private const NOMS_DES_ANIMATIONS = [
        'aucune' => 'Aucune',
        'flotte' => 'Flotte',
        'balance' => 'Se balance',
        'tourne' => 'Tourne sur lui-même',
        'brille' => 'Brille',
        'traverse' => 'Traverse la scène',
    ];

    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('image', ImageMediaType::class, ['label' => 'Image détourée', 'constraints' => [], 'attr' => ['placeholder' => '/medias/…']])
            ->add('taille', RangeType::class, [
                'label' => 'Taille',
                'required' => false,
                'attr' => ['min' => Scenes::TAILLE_MIN, 'max' => Scenes::TAILLE_MAX, 'step' => 0.05],
            ])
            ->add('animation', ChoiceType::class, [
                'label' => 'Animation',
                'choices' => Scenes::ANIMATIONS,
                'choice_label' => static fn (string $animation): string => self::NOMS_DES_ANIMATIONS[$animation] ?? $animation,
            ])
        ;
    }

    public function getBlockPrefix(): string
    {
        return 'objet_de_scene';
    }
}
