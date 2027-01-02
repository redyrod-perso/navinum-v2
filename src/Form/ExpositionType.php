<?php

namespace App\Form;

use App\Entity\Contexte;
use App\Entity\Exposition;
use App\Entity\Organisateur;
use App\Portail\Cartes;
use Doctrine\ORM\EntityRepository;
use Symfony\Bridge\Doctrine\Form\Type\EntityType;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\CheckboxType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\DateType;
use Symfony\Component\Form\Extension\Core\Type\IntegerType;
use Symfony\Component\Form\Extension\Core\Type\TextareaType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraints\NotNull;

class ExpositionType extends AbstractType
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
                'required' => true,
            ])
            ->add('slug', TextType::class, [
                'label' => 'Adresse dans le portail',
                'required' => false,
                'help' => 'Minuscules sans accent, chiffres et tirets (ex. « jardin-des-sculptures »). Vide : calculée depuis le libellé. Changer le libellé ne la change pas ; si vous la changez, les liens partagés et les QR codes déjà imprimés mènent à la nouvelle.',
                'attr' => ['maxlength' => 80, 'pattern' => '[a-z0-9]+(-[a-z0-9]+)*'],
            ])
            ->add('ordre', IntegerType::class, [
                'label' => 'Ordre dans le portail',
                'required' => false,
                'help' => 'De la plus petite valeur à la plus grande. Vide : après les expositions qui ont un ordre, par date de début puis par nom.',
                'attr' => ['min' => 0, 'max' => 9999],
            ])
            ->add('mode', ChoiceType::class, [
                'choices' => ReglagesPortailType::MODES,
                'expanded' => true,
                'label' => 'Mode de visite',
                'constraints' => [new NotNull(message: 'Choisissez le mode de l\'exposition.')],
                'help' => 'Vaut pour la page de l\'exposition et ses jeux dans le portail. Sur place, on y lit « 12 joueurs ici » et le nombre de parties à rejoindre s\'affiche seul, sans bouton, et les jeux s\'ouvrent en mode borne (appareil partagé : le joueur est déconnecté à la fin de sa partie). En ligne, jamais. Une nouvelle exposition prend d\'abord le mode réglé dans Réglages › Portail, qui reste celui des pages communes (accueil, profil).',
            ])
            ->add('affichage', ChoiceType::class, [
                'choices' => ['Un chemin : les parcours partent d\'un carrefour, 5 au plus' => Exposition::CHEMIN, 'Une carte : chaque parcours est un lieu à visiter, 20 au plus' => Exposition::CARTE],
                'expanded' => true,
                'label' => 'Affichage dans le portail',
                'help' => 'Sur la carte, les lieux se suivent dans l\'ordre des parcours. La position, la phrase et le repère de chacun se règlent sur la page du parcours.',
            ])
            ->add('fondCarte', ChoiceType::class, [
                'choices' => array_flip($this->cartes->fonds()),
                'label' => 'Fond de la carte',
                'required' => false,
                'placeholder' => 'Aucun',
                'help' => 'Obligatoire pour une carte.',
            ])
            ->add('bientot', BientotType::class, [
                'label' => 'Prochain lieu, annoncé « Bientôt »',
                'required' => false,
                'error_bubbling' => false,
                'help' => 'Facultatif, sur une carte seulement : un lieu montré au bout du tour, qui n\'ouvre rien. Ne l\'écrivez que s\'il peut être annoncé aux visiteurs. Videz tout pour l\'enlever.',
            ])
            ->add('enPreparation', CheckboxType::class, [
                'label' => 'En préparation : cachée aux visiteurs',
                'required' => false,
                'help' => 'Ni l\'exposition ni ses jeux ne sont dans le portail ; leurs adresses et leurs QR codes ne s\'ouvrent pas. Vous la préparez et l\'essayez ici. Un jeu déjà ouvert se termine normalement.',
            ])
            ->add('contexte', EntityType::class, [
                'class' => Contexte::class,
                'choice_label' => 'libelle',
                'label' => 'Contexte',
                'required' => false,
            ])
        ;
        if (!$options['restreint']) {
            // Seul l'admin choisit l'éditeur ; pour un organisateur, c'est le sien (imposé par le contrôleur, #228)
            $builder->add('organisateurEditeur', EntityType::class, [
                'class' => Organisateur::class,
                'query_builder' => static fn (EntityRepository $repo) => $repo->createQueryBuilder('o')->orderBy('o.libelle', \SortDirection::Ascending),
                'choice_label' => 'libelle',
                'label' => 'Organisateur éditeur',
                'required' => false,
            ]);
        }
        $builder
            ->add('organisateurDiffuseur', EntityType::class, [
                'class' => Organisateur::class,
                // Organisateur (non admin) : son organisateur, et le diffuseur déjà enregistré s'il en a un autre
                'query_builder' => static function (EntityRepository $repo) use ($options) {
                    $qb = $repo->createQueryBuilder('o')->orderBy('o.libelle', \SortDirection::Ascending);
                    if (!$options['restreint']) {
                        return $qb;
                    }
                    $ids = array_values(array_filter([$options['organisateur']?->getId(), $options['diffuseurActuel']?->getId()]));
                    if ([] === $ids) {
                        return $qb->andWhere('1 = 0');
                    }

                    return $qb->andWhere('o.id IN (:ids)')->setParameter('ids', array_map(static fn ($id) => $id->toRfc4122(), $ids));
                },
                'choice_label' => 'libelle',
                'label' => 'Organisateur diffuseur',
                'required' => false,
            ])
            ->add('synopsis', TextareaType::class, [
                'label' => 'Synopsis',
                'required' => false,
                'attr' => ['rows' => 5],
            ])
            ->add('description', TextareaType::class, [
                'label' => 'Description',
                'required' => false,
                'attr' => ['rows' => 8],
            ])
            ->add('question', TextType::class, [
                'label' => 'Question à découvrir',
                'required' => false,
                'help' => 'Petite surprise posée sur le chemin du portail avant l\'exposition (ex. « D\'où vient ce mot ? »). Texte simple, 150 caractères au plus. Pas montrée tant que cette exposition est la seule ouverte.',
                'attr' => ['maxlength' => 150],
            ])
            ->add('reponse', TextareaType::class, [
                'label' => 'Réponse à la question',
                'required' => false,
                'help' => 'Obligatoire avec une question. Texte simple, 400 caractères au plus.',
                'attr' => ['rows' => 3, 'maxlength' => 400],
            ])
            ->add('logo', ImageMediaType::class, [
                'label' => 'Logo',
                'required' => false,
            ])
            ->add('publics', TextType::class, [
                'label' => 'Publics',
                'required' => false,
                'help' => 'séparer les types de public par un point-virgule (enfants;adultes;adolescents)',
            ])
            ->add('langues', TextType::class, [
                'label' => 'Langues',
                'required' => false,
                'help' => 'séparer les langues par un point-virgule (fr;en)',
            ])
            ->add('url_illustration', TextType::class, [
                'label' => 'URL illustration',
                'required' => false,
            ])
            ->add('url_studio', TextType::class, [
                'label' => 'URL studio',
                'required' => false,
            ])
            ->add('start_at', DateType::class, [
                'label' => 'Commence le',
                'widget' => 'single_text',
                'required' => false,
            ])
            ->add('end_at', DateType::class, [
                'label' => 'Fini le',
                'widget' => 'single_text',
                'required' => false,
            ])
        ;
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults([
            'data_class' => Exposition::class,
            'organisateur' => null,
            // Diffuseur déjà enregistré (par un admin) : gardé dans les choix d'un organisateur
            'diffuseurActuel' => null,
            // Restreint par défaut : seul un admin passe `restreint: false` (choix libre de l'éditeur et du diffuseur)
            'restreint' => true,
        ]);
        $resolver->setAllowedTypes('organisateur', ['null', Organisateur::class]);
        $resolver->setAllowedTypes('diffuseurActuel', ['null', Organisateur::class]);
        $resolver->setAllowedTypes('restreint', 'bool');
    }
}

