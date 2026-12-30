<?php

namespace App\Form;

use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\Constraints\Length;
use Symfony\Component\Validator\Constraints\Regex;

/**
 * Champ « image » des formulaires de l'admin (#83) : adresse d'une image (`/medias/…` de la médiathèque, ou
 * adresse https), avec aperçu et bouton « Choisir dans la médiathèque » (thème `admin/form/champ_image.html.twig`).
 */
final class ImageMediaType extends AbstractType
{
    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'required' => false,
            'constraints' => self::contraintes(),
        ]);
    }

    /**
     * Contrôles d'une adresse d'image, les mêmes hors d'un formulaire (page d'un parcours, #819).
     *
     * @return list<Constraint>
     */
    public static function contraintes(): array
    {
        return [
            new Length(max: 255),
            // Anciennes valeurs (V1) acceptées telles quelles ; seules les adresses exécutables sont refusées
            new Regex(pattern: '/^\s*(javascript|vbscript|data):/i', match: false, message: 'Adresse d\'image non autorisée.'),
        ];
    }

    public function getParent(): string
    {
        return TextType::class;
    }

    public function getBlockPrefix(): string
    {
        return 'image_media';
    }
}
