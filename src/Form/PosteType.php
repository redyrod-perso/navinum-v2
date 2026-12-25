<?php

namespace App\Form;

use App\Entity\Exposition;
use App\Entity\Organisateur;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Portail\Portail;
use Doctrine\ORM\EntityRepository;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\IntegerType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/** Poste (#128). Un organisateur ne voit que ses expositions et leurs étapes ; sans organisateur, aucune. */
class PosteType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('nom', TextType::class, [
                'empty_data' => '', // champ vidé : message de validation, jamais d'erreur 500
                'label' => 'Nom',
                'help' => 'Pour le retrouver dans le musée, ex. « Écran de l\'entrée ».',
                'attr' => ['maxlength' => 120],
            ])
            ->add('exposition', EntityType::class, [
                'class' => Exposition::class,
                'query_builder' => static function (EntityRepository $repo) use ($options) {
                    $qb = $repo->createQueryBuilder('x')->orderBy('x.libelle', \SortDirection::Ascending);
                    if (!$options['restreint']) {
                        return $qb;
                    }
                    if (null === $options['organisateur']) {
                        return $qb->andWhere('1 = 0');
                    }

                    return $qb->andWhere('x.organisateurEditeur = :org OR x.organisateurDiffuseur = :org')
                        ->setParameter('org', $options['organisateur']->getId(), 'uuid');
                },
                'choice_label' => 'libelle',
                'placeholder' => 'Choisir une exposition',
                'label' => 'Exposition',
                'help' => 'Le poste prend le mode de son exposition, en ligne ou sur place.',
            ])
            ->add('destination', ChoiceType::class, [
                'choices' => array_flip(Poste::DESTINATIONS),
                'expanded' => true,
                'label' => 'Ce que le poste ouvre',
            ])
            ->add('etape', EntityType::class, [
                'class' => ParcoursInteractif::class,
                'query_builder' => static function (EntityRepository $repo) use ($options) {
                    $qb = $repo->createQueryBuilder('pi')->innerJoin('pi.parcours', 'p')->addSelect('p')->innerJoin('pi.interactif', 'i')->addSelect('i')
                        ->orderBy('p.libelle', \SortDirection::Ascending)->addOrderBy('pi.ordre', \SortDirection::Ascending);
                    if (!$options['restreint']) {
                        return $qb;
                    }
                    if (null === $options['organisateur']) {
                        return $qb->andWhere('1 = 0');
                    }

                    return $qb->andWhere('EXISTS (SELECT x.id FROM App\Entity\Exposition x WHERE p MEMBER OF x.parcours AND (x.organisateurEditeur = :org OR x.organisateurDiffuseur = :org))')
                        ->setParameter('org', $options['organisateur']->getId(), 'uuid');
                },
                'choice_label' => Portail::titre(...),
                'group_by' => static fn (ParcoursInteractif $etape): string => $etape->getParcours()->getLibelle(),
                'placeholder' => 'Choisir une étape',
                'required' => false,
                'label' => 'Étape',
                'help' => 'Pour « Une étape de l\'exposition ». Si l\'étape est retirée plus tard, le poste ouvre la page de l\'exposition.',
            ])
            ->add('delaiPresence', IntegerType::class, [
                'label' => '« Toujours là ? » après (secondes)',
                'help' => 'Temps sans toucher l\'écran avant de demander au joueur s\'il est toujours là : de 20 à 600.',
                'attr' => ['min' => 20, 'max' => 600],
            ])
            ->add('delaiFermeture', IntegerType::class, [
                'label' => 'Puis fermer la session après (secondes)',
                'help' => 'Sans réponse, l\'écran se libère pour le visiteur suivant : de 10 à 60.',
                'attr' => ['min' => 10, 'max' => 60],
            ])
            ->add('lecteurBadge', CheckboxType::class, [
                'label' => 'Cet écran a un lecteur de badges',
                'required' => false,
            ])
        ;
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Poste::class,
            'organisateur' => null,
            'restreint' => true, // seul un admin passe `restreint: false`
        ]);
        $resolver->setAllowedTypes('organisateur', ['null', Organisateur::class]);
        $resolver->setAllowedTypes('restreint', 'bool');
    }
}
