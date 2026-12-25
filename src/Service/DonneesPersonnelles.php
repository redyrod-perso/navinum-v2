<?php

namespace App\Service;

use App\Entity\LogVisite;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\Entity\VisiteurIdentite;
use App\Entity\VisiteurMedaille;
use App\Entity\WebhookEnvoi;
use App\Entity\Xp;
use App\Webhook\Webhooks;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Droits du visiteur sur ses données (RGPD, #92) : export, suppression de son compte, purge des invités inactifs et
 * des journaux anciens.
 *
 * Suppression = **anonymisation** : toutes les données personnelles sont effacées (adresse, mot de passe, nom,
 * prénom, date de naissance, lieu, avatar, comptes Google/…, appareils), le visiteur est désactivé et ne peut plus
 * se connecter, son badge est remis à zéro, la mémoire de ses interactifs est effacée ; ses parties, XP et médailles restent comptés dans les statistiques sans pouvoir être reliés à lui.
 */
final class DonneesPersonnelles
{
    public const PSEUDO_SUPPRIME = 'Visiteur supprimé';
    public const TYPE_SUPPRIME = 'supprime';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ProfilVisiteur $profils,
        private readonly VisiteurToken $jetons,
        private readonly Webhooks $webhooks,
        private readonly MemoireJoueurs $memoires,
        private readonly Badges $badges,
        private readonly SessionsDePoste $sessions,
        #[Autowire('%env(int:RGPD_INVITES_JOURS)%')] private readonly int $joursInvites,
        #[Autowire('%env(int:RGPD_JOURNAUX_JOURS)%')] private readonly int $joursJournaux,
    ) {
    }

    /**
     * Toutes les données du visiteur, lisibles (portabilité).
     *
     * @return array<string, mixed>
     */
    public function exporter(Visiteur $visiteur): array
    {
        $date = static fn (?\DateTimeInterface $d) => $d?->format(\DATE_ATOM);

        return [
            'exporteLe' => (new \DateTimeImmutable())->format(\DATE_ATOM),
            'profil' => $this->profils->lire($visiteur),
            // Champs de l'ancien modèle de données, remplis par l'admin ou un import : exportés aussi
            'autresDonnees' => [
                'genre' => $visiteur->getGenre(),
                'adresse' => $visiteur->getAdresse(),
                'codePostal' => $visiteur->getCodePostal(),
                'ville' => $visiteur->getVille(),
                'telephone' => $visiteur->getNumMobile(),
                'categorieSocioProfessionnelle' => $visiteur->getCsp()?->getLibelle(),
                'langue' => $visiteur->getLangue()?->getLibelle(),
                'preferencesMedias' => array_values(array_map(static fn ($p) => $p->getLibelle(), $visiteur->getPreferenceMedias()->toArray())),
                'identifiantsReseauxSociaux' => array_filter([
                    'facebook' => $visiteur->getFacebookId(), 'google' => $visiteur->getGoogleId(), 'twitter' => $visiteur->getTwitterId(),
                    'flickr' => $visiteur->getFlickrId(), 'dailymotion' => $visiteur->getDailymotionId(),
                ]),
            ],
            'compte' => [
                'type' => $visiteur->getType(),
                'creeLe' => $date($visiteur->getCreatedAt()),
                'conditionsAccepteesLe' => $date($visiteur->getConditionsAccepteesAt()),
                'emailVerifieLe' => $date($visiteur->getEmailVerifieAt()),
                'connexionsExternes' => array_map(static fn (VisiteurIdentite $i) => $i->getFournisseur(),
                    $this->em->getRepository(VisiteurIdentite::class)->findBy(['visiteur' => $visiteur])),
                'appareils' => array_map(static fn (VisiteurAppareil $a) => [
                    'ajouteLe' => $date($a->getCreatedAt()), 'derniereActivite' => $date($a->getLastSeenAt()), 'revoqueLe' => $date($a->getRevokedAt()),
                ], $this->em->getRepository(VisiteurAppareil::class)->findBy(['visiteur' => $visiteur], ['createdAt' => \SortDirection::Ascending])),
            ],
            // Badge du musée (#5) : jamais son numéro, que Navinum ne garde pas
            'badge' => null === ($badge = $this->badges->duVisiteur($visiteur)) ? null : ['depuis' => $date($badge->getAttribueAt())],
            'xp' => array_map(static fn (Xp $x) => [
                'date' => $date($x->getCreatedAt()), 'typologie' => $x->getTypologie()?->getLibelle(), 'points' => $x->getScore(),
            ], $this->em->getRepository(Xp::class)->findBy(['visiteur' => $visiteur], ['createdAt' => \SortDirection::Ascending])),
            'medailles' => array_map(static fn (VisiteurMedaille $m) => [
                'date' => $date($m->getCreatedAt()), 'medaille' => $m->getMedaille()->getLibelle(),
            ], $this->em->getRepository(VisiteurMedaille::class)->findBy(['visiteur' => $visiteur], ['createdAt' => \SortDirection::Ascending])),
            'parties' => array_map(static fn (LogVisite $l) => [
                'interactif' => $l->getInteractifLibelle(), 'debut' => $date($l->getStartAt()), 'fin' => $date($l->getEndAt()), 'score' => $l->getScore(),
            ], $this->em->getRepository(LogVisite::class)->findBy(['visiteur' => $visiteur], ['start_at' => \SortDirection::Ascending])),
            'memoireDesInteractifs' => $this->memoires->exporter($visiteur),
        ];
    }

    /** Supprime le compte : anonymisation complète et définitive (voir la classe). */
    public function supprimer(Visiteur $visiteur): void
    {
        $id = $visiteur->getId()->toRfc4122();
        $this->sessions->fermerDuVisiteur($visiteur); // écrans du musée, prévenus
        $this->jetons->revoquerTout($visiteur);
        foreach ($this->em->getRepository(VisiteurIdentite::class)->findBy(['visiteur' => $visiteur]) as $identite) {
            $this->em->remove($identite);
        }
        $this->badges->retirer($visiteur); // #5 : plus aucun lien entre le badge et la personne
        $this->memoires->effacerTout($visiteur); // progression gardée par les interactifs (#176)
        // Tous les champs personnels, y compris ceux de l'ancien modèle de données (réseaux sociaux, adresse…) ;
        // RgpdTest::testSuppressionEffaceTousLesChampsPersonnels échoue si un nouveau champ n'est pas traité ici.
        $visiteur->setEmail(null)->setPasswordSon(null)->setPrenom(null)->setNom(null)->setDateNaissance(null)
            ->setCodePostal(null)->setVille(null)->setAdresse(null)->setNumMobile(null)->setGenre(null)->setUrlAvatar(null)->setAvatarReglages(null)
            ->setHasPhoto(false)->setFacebookId(null)->setGoogleId(null)->setTwitterId(null)->setFlickrId(null)->setDailymotionId(null)
            ->setCsp(null)->setLangue(null)->setContexteCreation(null)->setConditionsAccepteesAt(null)
            ->setHasNewsletter(false)->setMontrerAuxAutres(false)->setPseudoSon(self::PSEUDO_SUPPRIME)
            ->setIsAnonyme(true)->setType(self::TYPE_SUPPRIME)->setIsActive(false)->setEmailVerifieAt(null);
        foreach ($visiteur->getPreferenceMedias()->toArray() as $preference) {
            $visiteur->removePreferenceMedia($preference);
        }
        $this->em->flush();
        // n8n / Brevo : retirer l'adresse des listes de diffusion
        $this->webhooks->publier('visiteur.supprime', ['visiteur' => ['id' => $id]]);
    }

    /**
     * Purge automatique (commande planifiée) : invités sans activité depuis `RGPD_INVITES_JOURS` jours (anonymisés),
     * journaux d'envoi des webhooks de plus de `RGPD_JOURNAUX_JOURS` jours (supprimés).
     *
     * @return array{invites: int, journaux: int}
     */
    public function purger(bool $simuler = false, ?\DateTimeImmutable $maintenant = null): array
    {
        $maintenant ??= new \DateTimeImmutable();
        $limiteInvites = $maintenant->modify(\sprintf('-%d days', max(1, $this->joursInvites)));
        // Invité inactif : créé avant la limite, et aucun appareil vu depuis
        $invites = $this->em->createQuery('SELECT v FROM '.Visiteur::class.' v WHERE v.type = :invite AND v.is_active = true AND v.createdAt < :limite
            AND NOT EXISTS (SELECT a.id FROM '.VisiteurAppareil::class.' a WHERE a.visiteur = v AND a.lastSeenAt >= :limite)')
            ->setParameter('invite', 'invite')->setParameter('limite', $limiteInvites)->getResult();
        $limiteJournaux = $maintenant->modify(\sprintf('-%d days', max(1, $this->joursJournaux)));
        $journaux = (int) $this->em->createQuery('SELECT COUNT(e.id) FROM '.WebhookEnvoi::class.' e WHERE e.createdAt < :limite')
            ->setParameter('limite', $limiteJournaux)->getSingleScalarResult();

        if (!$simuler) {
            foreach ($invites as $invite) {
                $this->supprimer($invite);
            }
            $this->em->createQuery('DELETE FROM '.WebhookEnvoi::class.' e WHERE e.createdAt < :limite')->setParameter('limite', $limiteJournaux)->execute();
        }

        return ['invites' => \count($invites), 'journaux' => $journaux];
    }
}
