<?php

namespace App\Form;

use App\Entity\Organisateur;
use App\Entity\ParcoursInteractif;
use App\Entity\RendezVous;
use App\Portail\Portail;
use Doctrine\ORM\EntityRepository;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\DateType;
use Symfony\Component\Form\Extension\Core\Type\IntegerType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\Extension\Core\Type\TimeType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/** Rendez-vous programmé (#501). */
class RendezVousType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('titre', TextType::class, [
                'empty_data' => '', // champ vidé : message de validation, jamais d'erreur 500
                'label' => 'Titre',
                'help' => 'Vu par les visiteurs, ex. « Défi du soir ».',
                'attr' => ['maxlength' => 100],
            ])
            ->add('etape', EntityType::class, [
                'class' => ParcoursInteractif::class,
                // Un organisateur ne voit que les étapes de ses expositions ; sans organisateur, aucune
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
                'choice_filter' => static fn (?ParcoursInteractif $etape): bool => null === $etape || RendezVous::maximum($etape) >= 2,
                'choice_label' => static fn (ParcoursInteractif $etape): string => Portail::titre($etape).' ('.RendezVous::maximum($etape).' joueurs au plus)',
                'group_by' => static fn (ParcoursInteractif $etape): string => $etape->getParcours()->getLibelle(),
                'placeholder' => 'Choisir un jeu',
                'label' => 'Jeu',
                'help' => 'Les jeux à plusieurs placés dans un parcours. La partie prend les réglages de cette étape.',
            ])
            ->add('repetition', ChoiceType::class, [
                'choices' => ['Une fois' => RendezVous::UNE_FOIS, 'Chaque jour d\'ouverture' => RendezVous::CHAQUE_JOUR, 'Certains jours' => RendezVous::CERTAINS_JOURS],
                'empty_data' => RendezVous::CHAQUE_JOUR,
                'label' => 'Répétition',
                'help' => 'Un rendez-vous n\'a lieu que si une exposition avec ce jeu est en cours ce jour-là. Si le musée ferme certains jours, choisir « Certains jours ».',
            ])
            ->add('jour', DateType::class, [
                'label' => 'Jour',
                'widget' => 'single_text',
                'input' => 'datetime_immutable',
                'required' => false,
                'help' => 'Pour « Une fois ».',
            ])
            ->add('jours', ChoiceType::class, [
                'choices' => array_flip(array_map(mb_ucfirst(...), RendezVous::JOURS)),
                'multiple' => true,
                'expanded' => true,
                'required' => false,
                'label' => 'Jours de la semaine',
                'help' => 'Pour « Certains jours ».',
            ])
            ->add('heure', TimeType::class, [
                'label' => 'Heure',
                'widget' => 'single_text',
                'input' => 'datetime_immutable',
                'help' => 'Heure de Paris.',
            ])
            ->add('ouverture', IntegerType::class, [
                'label' => 'Ouvrir la partie avant l\'heure (minutes)',
                'attr' => ['min' => 0, 'max' => RendezVous::OUVERTURE_MAX],
                'help' => 'Le premier visiteur arrivé devient l\'hôte et lance la partie. Sans joueur 15 minutes après l\'heure, elle est fermée. Rejoindre demande un compte qui se montre aux autres (réglage du profil) : un rendez-vous sert donc surtout en ligne. Sur une borne, un badge ou un simple pseudo montre l\'annonce, sans bouton « Rejoindre ».',
            ])
            ->add('places', IntegerType::class, [
                'label' => 'Places',
                'required' => false,
                'attr' => ['min' => 2],
                'help' => 'Vide : le maximum du jeu.',
            ])
            ->add('compteARebours', CheckboxType::class, [
                'label' => 'Montrer un compte à rebours sur le portail',
                'required' => false,
            ])
            ->add('actif', CheckboxType::class, [
                'label' => 'Actif',
                'required' => false,
            ])
        ;
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => RendezVous::class,
            'organisateur' => null,
            'restreint' => true, // seul un admin passe `restreint: false`
        ]);
        $resolver->setAllowedTypes('organisateur', ['null', Organisateur::class]);
        $resolver->setAllowedTypes('restreint', 'bool');
    }
}
