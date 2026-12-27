<?php

namespace App\Controller\Admin;

use App\Entity\Exposition;
use App\Entity\ParcoursInteractif;
use App\Form\SceneType;
use App\Portail\SaisieDeScene;
use App\Portail\Scenes;
use Symfony\Component\Form\FormError;
use Symfony\Component\Form\FormInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Onglet « Scène » (#604) de la fiche d'une exposition et de la page d'une étape : même formulaire, même
 * enregistrement. Le contrôleur a déjà vérifié les droits sur l'exposition ou l'étape.
 */
trait SceneAdminTrait
{
    /** @param array<string, mixed> $vue variables propres à la page */
    private function pageDeScene(Request $request, Exposition|ParcoursInteractif $cible, Scenes $scenes, SaisieDeScene $saisie, string $gabarit, array $vue): Response
    {
        $etape = $cible instanceof ParcoursInteractif;
        // « Revenir à la scène automatique » : un formulaire à part, sans les champs de la scène
        if ($request->isMethod('POST') && $request->request->has('automatique')) {
            $this->checkCsrf($request, 'scene'.$cible->getId());

            return $this->enregistrerScene($request, $cible, null, $saisie);
        }

        $form = $this->createForm(SceneType::class, $saisie->valeurs($cible));
        $form->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            $valeurs = $form->getData();
            if (SaisieDeScene::AUTOMATIQUE === $valeurs['mode']) {
                return $this->enregistrerScene($request, $cible, null, $saisie);
            }
            $scene = $saisie->scene($valeurs, $cible->getScene());
            if ([] === $erreurs = $scenes->erreurs($scene)) {
                return $this->enregistrerScene($request, $cible, $scene, $saisie);
            }
            foreach ($erreurs as $champ => $message) {
                self::champDeScene($form, $champ)->addError(new FormError($message));
            }
        }

        return $this->render($gabarit, $vue + [
            'form' => $form,
            'etape' => $etape,
            'image_etape' => $etape && null !== $cible->getImage(),
            'erreurs' => self::erreursDeSaisie($form),
            'composee' => null !== $cible->getScene(), // une scène est enregistrée
            'montree' => ($etape ? $scenes->pourEtape($cible) : $scenes->pourExposition($cible))['origine'],
            'automatique' => $scenes->automatique($cible),
            'sol_enregistre' => $saisie->solEnregistre($cible->getScene()),
            'avec_fond' => $form->isSubmitted() ? [] : $saisie->objetsAvecFond($cible->getScene()),
            'jeton' => 'scene'.$cible->getId(),
        ]);
    }

    private function enregistrerScene(Request $request, Exposition|ParcoursInteractif $cible, ?array $scene, SaisieDeScene $saisie): Response
    {
        $avant = $cible->getScene();
        $cible->setScene($scene);
        $this->em->flush();
        if (null === $scene && null !== $avant) {
            $this->addFlash('success', 'Scène composée supprimée : '.($cible instanceof Exposition ? 'l\'exposition a retrouvé' : 'l\'étape a retrouvé').' sa scène automatique.');
        } elseif ([] !== $rangs = $saisie->objetsAvecFond($scene)) {
            $numeros = implode(', ', array_map(static fn (int $rang): int => $rang + 1, $rangs));
            $this->addFlash('warning', 'Scène enregistrée, avec une remarque : '.(1 === \count($rangs)
                ? "l'image de l'objet $numeros n'a pas de fond transparent." : "les images des objets $numeros n'ont pas de fond transparent."));
        } else {
            $this->addFlash('success', 'Scène enregistrée.');
        }

        return $this->redirect($request->getUri());
    }

    /** Champ du formulaire qui correspond à un champ de la scène (ex. `objets[1].image`), sinon le plus proche. */
    private static function champDeScene(FormInterface $form, string $champ): FormInterface
    {
        foreach (preg_split('/[.\[\]]+/', $champ, -1, \PREG_SPLIT_NO_EMPTY) as $nom) {
            $enfant = ctype_digit($nom) ? array_values($form->all())[(int) $nom] ?? null : ($form->has($nom) ? $form->get($nom) : null);
            if (null === $enfant) {
                break;
            }
            $form = $enfant;
        }

        return $form;
    }

    /**
     * Résumé des erreurs, avec un lien vers chaque champ.
     *
     * @return list<array{champ: string, id: ?string, message: string}>
     */
    private static function erreursDeSaisie(FormInterface $form): array
    {
        $erreurs = [];
        foreach ($form->getErrors(true) as $erreur) {
            $noms = [];
            $libelles = [];
            for ($champ = $erreur->getOrigin(); null !== $champ && !$champ->isRoot(); $champ = $champ->getParent()) {
                array_unshift($noms, $champ->getName());
                $nom = $champ->getParent()?->getName();
                array_unshift($libelles, 'etapes' === $champ->getName() && [] !== $libelles ? null : ('objets' === $nom
                    ? 'Objet '.(1 + (int) array_search($champ, array_values($champ->getParent()->all()), true))
                    : ('objets' === $champ->getName() && [] !== $libelles ? null : $champ->getConfig()->getOption('label'))));
            }
            $erreurs[] = [
                'champ' => implode(', ', array_filter($libelles)),
                'id' => [] === $noms ? null : $form->getName().'_'.implode('_', $noms),
                'message' => $erreur->getMessage(),
            ];
        }

        return $erreurs;
    }
}
