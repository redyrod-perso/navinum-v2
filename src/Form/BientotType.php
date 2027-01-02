<?php

namespace App\Form;

use App\Portail\Cartes;
use App\Validator\BientotValide;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\NumberType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;

/** Lieu « Bientôt » d'une exposition en carte (#877) ; tout vide : aucun. */
class BientotType extends AbstractType
{
    public function __construct(private readonly Cartes $cartes)
    {
    }

    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $nombre = static fn (string $label, int $max, string $exemple): array => [
            'label' => $label,
            'required' => false,
            'html5' => true,
            'scale' => 6,
            'invalid_message' => "Un nombre de -$max à $max est attendu.",
            'attr' => ['min' => -$max, 'max' => $max, 'step' => 'any', 'placeholder' => $exemple],
        ];
        $builder
            ->add('nom', TextType::class, ['label' => 'Nom du lieu', 'required' => false, 'attr' => ['maxlength' => BientotValide::LONGUEURS['nom']]])
            ->add('latitude', NumberType::class, $nombre('Latitude', 90, '48.8566'))
            ->add('longitude', NumberType::class, $nombre('Longitude', 180, '2.3522'))
            ->add('phrase', TextType::class, ['label' => 'Phrase sous le nom', 'required' => false, 'attr' => ['maxlength' => BientotValide::LONGUEURS['phrase']]])
            ->add('repere', ChoiceType::class, ['choices' => array_flip($this->cartes->reperes()), 'label' => 'Repère', 'required' => false, 'placeholder' => 'Des maisons'])
        ;
    }
}
