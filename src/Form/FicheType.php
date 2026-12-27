<?php

namespace App\Form;

use App\Portail\Fiches;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\FormType;
use Symfony\Component\Form\Extension\Core\Type\TextareaType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/**
 * Fiche d'un jeu sur le portail réglée par le musée (#705) : tous les champs sont facultatifs, vide il suit le jeu. Format et
 * messages d'erreur : `App\Portail\Fiches`, reportés sur chaque champ par le contrôleur.
 */
final class FicheType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $etapes = $builder->create('etapes', FormType::class, ['label' => 'Chemin']);
        for ($i = 0; $i < Fiches::ETAPES_MAX; ++$i) {
            $etapes->add((string) $i, FicheEtapeType::class, ['label' => 'Étape '.($i + 1)]);
        }
        $builder
            ->add('sousTitre', TextType::class, ['label' => 'Sous-titre', 'required' => false, 'attr' => ['maxlength' => Fiches::AFFICHE['sousTitre']]])
            ->add('duree', TextType::class, ['label' => 'Durée', 'required' => false, 'attr' => ['maxlength' => Fiches::AFFICHE['duree']]])
            ->add('texte', TextareaType::class, ['label' => 'Texte', 'required' => false, 'attr' => ['maxlength' => Fiches::AFFICHE['texte'], 'rows' => 5]])
            ->add($etapes)
            ->add('arrivee', FicheEtapeType::class, ['label' => 'Arrivée'])
        ;
        if ([] === $options['niveaux']) {
            return;
        }
        // Phrase d'accroche de chaque niveau de difficulté (#706), montrée au choix du niveau
        $niveaux = $builder->create('niveaux', FormType::class, ['label' => 'Niveaux de difficulté']);
        foreach ($options['niveaux'] as $niveau) {
            $nom = str_starts_with($niveau['id'], '-') ? 'n'.$niveau['id'] : $niveau['id']; // un nom de champ ne commence pas par un tiret
            $niveaux->add($builder->create($nom, FormType::class, ['label' => $niveau['nom'], 'property_path' => '['.$niveau['id'].']'])
                ->add('texte', TextareaType::class, ['label' => 'Phrase du niveau « '.$niveau['nom'].' »', 'required' => false, 'attr' => ['maxlength' => Fiches::NIVEAU['texte'], 'rows' => 2]]));
        }
        $builder->add($niveaux);
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefault('niveaux', []); // ceux que déclare le jeu : [{ id, nom }]
        $resolver->setAllowedTypes('niveaux', 'array');
    }

    public function getBlockPrefix(): string
    {
        return 'fiche';
    }
}
