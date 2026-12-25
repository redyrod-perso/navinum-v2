<?php

namespace App\Form;

use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\Form\FormView;
use Symfony\Component\OptionsResolver\OptionsResolver;

class RfidType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            // Jamais le numéro enregistré (seule son empreinte est gardée) : seulement un nouveau, saisi ou lu
            ->add('numero', TextType::class, [
                'label' => 'Numéro du badge',
                'mapped' => false,
                'required' => false,
                'help' => $options['numero_enregistre']
                    ? 'Déjà enregistré, jamais affiché. Laisser vide pour le garder.'
                    : 'Passer le badge sur le lecteur, ou saisir son numéro. Il ne sera plus jamais affiché.',
                'attr' => ['autocomplete' => 'off'],
            ])
            ->add('libelle', TextType::class, [
                'label' => 'Repère',
                'required' => false,
                'help' => 'Pour le reconnaître à l’accueil, ex. « Badge 12 ».',
            ])
            ->add('type', ChoiceType::class, [
                'label' => 'Type',
                'choices' => ['Visiteur' => Rfid::TYPE_VISITEUR, 'Animateur' => Rfid::TYPE_ANIMATEUR, 'Administrateur' => Rfid::TYPE_ADMIN],
            ])
            ->add('groupe', EntityType::class, [
                'class' => RfidGroupe::class,
                'choice_label' => 'nom',
                'label' => 'Groupe',
                'required' => false,
            ])
            ->add('isActive', CheckboxType::class, [
                'label' => 'Est actif',
                'required' => false,
                'help' => 'Décoché (badge perdu ou volé) : le badge est aussi retiré à son joueur.',
            ])
            ->add('isResettable', CheckboxType::class, [
                'label' => 'Remis à zéro chaque nuit',
                'required' => false,
                'help' => 'Décoché : jamais remis à zéro, ni la nuit ni avec son groupe. Un badge d’animateur ou d’administrateur ne l’est jamais.',
            ])
            ->add('isTosync', CheckboxType::class, [
                'label' => 'A synchroniser',
                'required' => false,
            ])
        ;
    }

    /** Fiche refusée : le numéro saisi n'est pas renvoyé dans la page, il est à lire de nouveau. */
    public function finishView(FormView $view, FormInterface $form, array $options): void
    {
        $view['numero']->vars['value'] = '';
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Rfid::class,
            'numero_enregistre' => false,
        ]);
    }
}

