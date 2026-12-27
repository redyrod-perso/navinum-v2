<?php

namespace App\Form;

use App\Portail\Fiches;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\TextareaType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;

/** Une étape du chemin de la fiche d'un jeu, ou son arrivée (#705) : {@see FicheType}. */
final class FicheEtapeType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('titre', TextType::class, ['label' => 'Titre', 'required' => false, 'attr' => ['maxlength' => Fiches::ETAPE['titre']]])
            ->add('texte', TextareaType::class, ['label' => 'Texte', 'required' => false, 'attr' => ['maxlength' => Fiches::ETAPE['texte'], 'rows' => 3]])
            // Contrôle de l'adresse : celui de Fiches, un seul message par champ
            ->add('image', ImageMediaType::class, ['label' => 'Image', 'constraints' => [], 'attr' => ['placeholder' => '/medias/…']])
            ->add('cachee', CheckboxType::class, ['label' => 'Ne pas montrer', 'required' => false])
        ;
    }
}
