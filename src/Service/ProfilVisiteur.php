<?php

namespace App\Service;

use App\Entity\Visiteur;
use App\Webhook\Webhooks;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Profil du visiteur (#91), lu et modifié par lui-même (« Mon profil » du portail) : jamais visible par les autres.
 *
 * Champs retenus avec le porteur du projet : pseudo, avatar (galerie, puis réglages de l'avatar dessiné, #404 :
 * `avatarReglages`, valeurs du catalogue seulement, `AvatarReglages`), et pour un compte : prénom, nom, date de
 * naissance, genre (#669, `Visiteur::GENRES` ou vide), code postal, ville, consentement newsletter (décoché par défaut).
 * Écartés : CSP, adresse postale, mobile. Un invité ne règle que son pseudo et son avatar. Chaque modification émet le webhook `visiteur.modifie`
 * (consentement newsletter à respecter par n8n / Brevo).
 */
final class ProfilVisiteur
{
    /** Avatars proposés (fichiers /theme/avatars/<nom>.svg). */
    public const AVATARS = ['boussole', 'vague', 'etoile', 'soleil', 'feuille', 'poisson', 'palette', 'couronne'];
    private const CHAMPS_COMPTE = ['prenom', 'nom', 'dateNaissance', 'genre', 'codePostal', 'ville', 'newsletter', 'montrerAuxAutres'];

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly Webhooks $webhooks,
    ) {
    }

    /** @return array<string, mixed> */
    public function lire(Visiteur $visiteur): array
    {
        $compte = CompteVisiteur::TYPE === $visiteur->getType();

        return [
            'id' => $visiteur->getId()->toRfc4122(),
            'pseudo' => VisiteurToken::pseudo($visiteur),
            'avatar' => \in_array($visiteur->getUrlAvatar(), self::AVATARS, true) ? $visiteur->getUrlAvatar() : null,
            'avatarReglages' => self::avatarReglages($visiteur),
            'compte' => $compte,
            'email' => $compte ? $visiteur->getEmail() : null,
            'emailVerifie' => null !== $visiteur->getEmailVerifieAt(),
            'prenom' => $visiteur->getPrenom(),
            'nom' => $visiteur->getNom(),
            'dateNaissance' => $visiteur->getDateNaissance()?->format('Y-m-d'),
            'genre' => $visiteur->getGenre(),
            'codePostal' => $visiteur->getCodePostal(),
            'ville' => $visiteur->getVille(),
            'newsletter' => (bool) $visiteur->getHasNewsletter(),
            // « Me montrer aux autres visiteurs » (#400) : décochée par défaut, compte seulement
            'montrerAuxAutres' => $compte && $visiteur->isMontrerAuxAutres(),
        ];
    }

    /**
     * Réglages de l'avatar dessiné (#404), ou null : ceux enregistrés avant un changement du catalogue qui ne sont plus
     * valables ne sont pas rendus (l'avatar de la galerie s'affiche).
     *
     * @return array<string, int|string>|null
     */
    public static function avatarReglages(Visiteur $visiteur): ?array
    {
        try {
            return null === $visiteur->getAvatarReglages() ? null : AvatarReglages::valider($visiteur->getAvatarReglages());
        } catch (CompteRefuse) {
            return null;
        }
    }

    /**
     * Modifie les champs fournis (les autres restent inchangés) ; chaîne vide = effacer.
     *
     * @param array<string, mixed> $donnees
     *
     * @return array<string, mixed> le profil à jour
     *
     * @throws CompteRefuse code VALIDATION
     */
    public function modifier(Visiteur $visiteur, array $donnees): array
    {
        $compte = CompteVisiteur::TYPE === $visiteur->getType();
        if (!$compte && [] !== array_intersect(array_keys($donnees), self::CHAMPS_COMPTE)) {
            throw new CompteRefuse('VALIDATION', 'Crée un compte pour compléter ton profil (prénom, newsletter…).');
        }
        $modifies = [];
        $texte = static function (string $champ, int $max) use ($donnees): ?string {
            $v = $donnees[$champ];
            if (null !== $v && !\is_string($v)) {
                throw new CompteRefuse('VALIDATION', \sprintf('Champ « %s » invalide.', $champ));
            }
            $v = null === $v ? '' : trim($v);
            if (mb_strlen($v) > $max) {
                throw new CompteRefuse('VALIDATION', \sprintf('Champ « %s » trop long (%d caractères au plus).', $champ, $max));
            }

            return '' === $v ? null : $v;
        };

        if (\array_key_exists('pseudo', $donnees)) {
            $pseudo = $texte('pseudo', 40);
            if (null === $pseudo || mb_strlen($pseudo) < 2) {
                throw new CompteRefuse('VALIDATION', 'Le pseudo doit faire entre 2 et 40 caractères.');
            }
            $visiteur->setPseudoSon($pseudo);
            $modifies[] = 'pseudo';
        }
        if (\array_key_exists('avatar', $donnees)) {
            $avatar = $donnees['avatar'];
            if (null !== $avatar && !\in_array($avatar, self::AVATARS, true)) {
                throw new CompteRefuse('VALIDATION', 'Avatar inconnu.');
            }
            $visiteur->setUrlAvatar($avatar);
            $modifies[] = 'avatar';
        }
        if (\array_key_exists('avatarReglages', $donnees)) {
            // null : l'avatar dessiné est retiré (l'avatar de la galerie reste affiché)
            $visiteur->setAvatarReglages(null === $donnees['avatarReglages'] ? null : AvatarReglages::valider($donnees['avatarReglages']));
            $modifies[] = 'avatarReglages';
        }
        if (\array_key_exists('montrerAuxAutres', $donnees)) {
            if (!\is_bool($donnees['montrerAuxAutres'])) {
                throw new CompteRefuse('VALIDATION', 'Champ « montrerAuxAutres » invalide.');
            }
            $visiteur->setMontrerAuxAutres($donnees['montrerAuxAutres']);
            $modifies[] = 'montrerAuxAutres';
        }
        foreach (['prenom' => 80, 'nom' => 80, 'ville' => 100] as $champ => $max) {
            if (\array_key_exists($champ, $donnees)) {
                $visiteur->{'set'.ucfirst($champ)}($texte($champ, $max));
                $modifies[] = $champ;
            }
        }
        if (\array_key_exists('codePostal', $donnees)) {
            $cp = $texte('codePostal', 10);
            if (null !== $cp && !preg_match('/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/', $cp)) {
                throw new CompteRefuse('VALIDATION', 'Code postal invalide.');
            }
            $visiteur->setCodePostal($cp);
            $modifies[] = 'codePostal';
        }
        if (\array_key_exists('dateNaissance', $donnees)) {
            $date = $texte('dateNaissance', 10);
            $naissance = null === $date ? null : \DateTime::createFromFormat('!Y-m-d', $date);
            if (null !== $date && (false === $naissance || $naissance->format('Y-m-d') !== $date
                || $naissance > new \DateTime('today') || $naissance < new \DateTime('-120 years'))) {
                throw new CompteRefuse('VALIDATION', 'Date de naissance invalide.');
            }
            $visiteur->setDateNaissance($naissance ?: null);
            $modifies[] = 'dateNaissance';
        }
        if (\array_key_exists('genre', $donnees)) {
            $genre = $texte('genre', 10);
            if (null !== $genre && !\in_array($genre, Visiteur::GENRES, true)) {
                throw new CompteRefuse('VALIDATION', 'Genre inconnu.');
            }
            $visiteur->setGenre($genre);
            $modifies[] = 'genre';
        }
        if (\array_key_exists('newsletter', $donnees)) {
            if (!\is_bool($donnees['newsletter'])) {
                throw new CompteRefuse('VALIDATION', 'Champ « newsletter » invalide (vrai ou faux).');
            }
            $visiteur->setHasNewsletter($donnees['newsletter']);
            $modifies[] = 'newsletter';
        }

        if ([] !== $modifies) {
            $this->em->flush();
            $this->webhooks->publier('visiteur.modifie', ['visiteur' => Webhooks::visiteur($visiteur), 'champs' => $modifies]);
        }

        return $this->lire($visiteur);
    }
}
