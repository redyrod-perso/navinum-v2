<?php

namespace App\Form;

use App\Entity\ReglagesPortail;
use App\Portail\Reglages;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/** Réglages du portail (#504) : mode, et un champ `<lieu>_<un|plusieurs>` par texte de présence. */
class ReglagesPortailType extends AbstractType
{
    /** Les deux modes en mots, les mêmes pour le portail et pour une exposition (#313). */
    public const MODES = [
        'En ligne : chacun sur son appareil' => ReglagesPortail::EN_LIGNE,
        'Sur place : au musée, sur ses écrans partagés (bornes)' => ReglagesPortail::SUR_PLACE,
    ];

    private const NOMBRES = ['un' => 'Un seul joueur', 'plusieurs' => 'Plusieurs joueurs'];

    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder->add('mode', ChoiceType::class, [
            'choices' => self::MODES,
            'expanded' => true,
            'label' => 'Mode du portail',
            'help' => 'Pour les pages communes (accueil, « En ce moment », profil), et proposé à la création d\'une exposition. Chaque exposition a ensuite son propre mode, dans sa fiche : le changer ici ne change pas les expositions existantes.',
        ]);
        foreach (ReglagesPortail::LIEUX as $lieu) {
            foreach (self::NOMBRES as $nombre => $libelle) {
                $builder->add($lieu.'_'.$nombre, TextType::class, [
                    'property_path' => "presence[$lieu][$nombre]",
                    'required' => false,
                    'label' => $libelle,
                    'help' => \sprintf('Vide : « %s » en ligne, « %s » sur place.', Reglages::PRESENCE[ReglagesPortail::EN_LIGNE][$nombre], Reglages::PRESENCE[ReglagesPortail::SUR_PLACE][$nombre]),
                    'attr' => ['maxlength' => ReglagesPortail::TEXTE_MAX],
                ]);
            }
        }
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults(['data_class' => ReglagesPortail::class]);
    }
}
