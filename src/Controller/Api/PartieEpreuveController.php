<?php

namespace App\Controller\Api;

use App\Partie\AccesPartie;
use App\Partie\Bots;
use App\Partie\CanalPartie;
use App\Partie\ConfigurationPartie;
use App\Partie\Difficultes;
use App\Partie\EnregistrementPartie;
use App\Partie\Epreuve\Activite;
use App\Partie\Epreuve\Conjoint;
use App\Partie\Epreuve\Dependances;
use App\Partie\Epreuve\Deroulement;
use App\Partie\Epreuve\Enchainement;
use App\Partie\Epreuve\Indices;
use App\Partie\Epreuve\Limite;
use App\Partie\Epreuve\Regles;
use App\Partie\Epreuve\Tirage;
use App\Partie\Epreuve\Verdict;
use App\Partie\Horloge;
use App\Partie\InvitationsNominatives;
use App\Partie\LecturePartie;
use App\Partie\Parties;
use App\Partie\Places;
use App\Partie\Refus;
use App\Partie\Repartition;
use App\Partie\Retour;
use App\Partie\Verification;
use App\Security\PorteeDeSession;
use App\TempsReel\TempsReel;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Déroulement d'une partie : lancement par le leader, épreuve vérifiée par le serveur (`src/Partie/Epreuve/`, une classe
 * par règle), fin, score. Aucune règle propre à un jeu : tout se règle par la configuration de l'interactif.
 *
 * Dépendances (#256) : les éléments d'une épreuve peuvent en requérir d'autres (`x-navinum.epreuve.requiert`) ;
 * l'état publié donne à chaque joueur ses `verrouilles`, `verifier` refuse un élément verrouillé (409 `VERROUILLE`).
 * Éléments conjoints (#258) : `x-navinum.epreuve.conjoint` exige plusieurs joueurs distincts dans une fenêtre ;
 * `verifier` garde les activations dans l'état de la partie et publie `epreuve.attente` au groupe.
 * Épreuves enchaînées (#467, `Enchainement`, `x-navinum.partie.enchainement`) : la fin d'une épreuve ne termine pas la
 * partie ; le leader lance la suivante (`POST /api/session/{id}/epreuve`) ou termine la partie (`POST …/terminer`).
 */
class PartieEpreuveController extends AbstractController
{
    /** Longueur maximale de la variante choisie par le leader. */
    private const VARIANTE_MAX = 100;

    public function __construct(
        private readonly AccesPartie $acces,
        private readonly Parties $sessions,
        private readonly ConfigurationPartie $configurations,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
        private readonly Horloge $horloge,
        private readonly TempsReel $tempsReel,
    ) {
    }

    /** Variante choisie par le leader : facultative, une valeur simple de VARIANTE_MAX caractères au plus. */
    private static function varianteValide(mixed $variante): bool
    {
        return null === $variante || (\is_scalar($variante) && mb_strlen((string) $variante) <= self::VARIANTE_MAX);
    }

    private static function elementInconnu(): JsonResponse
    {
        return Refus::erreur('Élément inconnu pour cette partie.', 'VALIDATION', 400);
    }

    private static function elementVerrouille(): JsonResponse
    {
        return Refus::erreur('Cet élément est encore verrouillé : règle d\'abord ceux qu\'il requiert.', 'VERROUILLE', 409);
    }

    #[Route('/api/session/{sessionId}/start', name: 'api_session_start', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function startSession(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->demarrer($sessionId, $request));
    }

    private function demarrer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        // Variante choisie par le leader (libre : un thème, une scène, un niveau…), facultative
        $variante = $data['variante'] ?? null;
        if (!self::varianteValide($variante)) {
            return Refus::erreur('Variante invalide.', 'VALIDATION', 400);
        }
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }

        $session = $this->sessions->get($sessionId);
        if (!$session) {
            return Refus::introuvable();
        }

        if ($session['status'] !== 'lobby') {
            return Refus::erreur('La partie a déjà commencé.', 'PARTIE_DEMARREE', 409);
        }

        // Vérifier que le joueur est bien le leader
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index || !isset($session['leader']) || $session['leader'] !== $session['players'][$index]['name']) {
            return Refus::erreur('Seul le leader du groupe peut démarrer la partie.', 'NON_LEADER', 403);
        }
        // Places (#426) : assez de joueurs, ou seul si le jeu le permet
        if (!Places::lancable($session, \count($session['players']))) {
            return Refus::erreur(\sprintf('Il faut au moins %d joueurs pour lancer cette partie.', $session['minPlayers']), 'JOUEURS_INSUFFISANTS', 409);
        }

        // Épreuve : la clé désigne des éléments secrets de la configuration, vérifiés par le serveur
        $cle = $data['epreuve'] ?? null;
        if (null !== $cle) {
            $session = $this->lancerEpreuve($session, $cle, $variante);
            if ($session instanceof JsonResponse) {
                return $session;
            }
        }

        $partie = $this->configurations->resoudre($session);
        $session = self::repartir($session, $partie);
        // Bot (#332, `x-navinum.bot`) : un seul joueur présent au départ → un bot joue avec lui, piloté par son appareil
        $session = Bots::demarrer($session, Bots::declaration($partie['schema'] ?? null), $partie['config'] ?? []);

        // Invitations sans réponse annulées au lancement (#426), leurs invités prévenus après l'enregistrement
        [$session, $annulees] = InvitationsNominatives::annuler($session, time());

        // Démarrer la partie
        if (null !== $partie) {
            $session['reglages'] = ConfigurationPartie::nouvelleCle(); // réglages gardés jusqu'à la fin (#821)
        }
        $session = Retour::lancer($session); // seul joueur : partie gardée plus longtemps (#809)
        $session['status'] = 'playing';
        $session['variante'] = $variante;
        $session['startedAt'] = time();
        // Horloge commune : début absolu en millisecondes (les échéances d'un jeu s'en déduisent)
        $session['debut'] = $this->horloge->maintenant();
        $session = $this->enregistrement->enregistrer($sessionId, $session);
        if (null !== $partie) {
            $this->configurations->garder($sessionId, $session, $partie);
        }
        $this->canal->publierEtat($sessionId, $session, LecturePartie::nomDuJoueur($session, $index));
        foreach ($annulees as $invitation) {
            $this->tempsReel->publier(InvitationsNominatives::topic($invitation['visiteur']), 'invitation.annulee', ['id' => $invitation['id']], journal: ['partie' => $session['code'] ?? null]);
        }

        // État de la partie (épreuve : total, mode, échéance fixés par le serveur)
        return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($session)]);
    }

    /**
     * Démarre l'épreuve `$cle` (au lancement de la partie, ou épreuve suivante #467), tirage compris (#345). Rend la
     * partie à jour, ou une erreur 400 `VALIDATION` (clé inconnue, configuration introuvable, tirage impossible). La
     * première épreuve fige le niveau de difficulté (#571).
     */
    private function lancerEpreuve(array $session, mixed $cle, mixed $variante): array|JsonResponse
    {
        $epreuve = \is_string($cle) && '' !== $cle && \strlen($cle) <= 500 ? $this->epreuve($session, $cle) : null;
        if (null === $epreuve) {
            return Refus::erreur('Aucun élément à trouver pour cette partie (clé inconnue ou configuration introuvable).', 'VALIDATION', 400);
        }
        // Tirage (#345) : les éléments joués sont tirés au hasard, par lots, au démarrage de l'épreuve
        $lots = null;
        if (null !== $epreuve['regles']['tirage']) {
            $lots = Tirage::tirer($epreuve['elements'], $epreuve['regles']['tirage']);
            if (null === $lots) {
                return Refus::erreur('Tirage impossible : lots invalides ou pas assez d\'éléments dans la configuration.', 'VALIDATION', 400);
            }
        }

        $session = Difficultes::figer($session);

        return Enchainement::actif($session)
            ? Enchainement::suivante($session, $cle, $epreuve['regles'], $this->horloge->maintenant(), $lots, $variante)
            : Deroulement::demarrer($session, $cle, $epreuve['regles'], $this->horloge->maintenant(), $lots);
    }

    /** Informations réparties (#257) : chaque élément d'une liste `x-navinum.repartition` va à un joueur (au départ de chaque épreuve). */
    private static function repartir(array $session, ?array $partie): array
    {
        $reparties = null !== $partie ? Repartition::elements($partie['schema'], $partie['config']) : null;
        if (null !== $reparties) {
            $session['repartition'] = Repartition::demarrer(array_keys($reparties['elements']), array_column($session['players'], 'visiteur'), $reparties['absence']);
        }

        return $session;
    }

    /**
     * Épreuve suivante dans la même partie (#467, `x-navinum.partie.enchainement`), lancée par le leader. Corps
     * `{ epreuve, variante? }` (pointeur des éléments, comme au démarrage). L'épreuve précédente doit être terminée
     * (sinon 409 `EPREUVE_EN_COURS` ; échue, elle est terminée d'abord). Joueurs, présence, positions et état partagé
     * restent ; trouvés, essais, indices, tirage et répartition repartent de zéro ; `epreuve.rang` monte de 1 et
     * l'épreuve terminée rejoint `session.epreuves`. → `{ status, session }`, publié au groupe (`partie.etat`).
     * Erreurs : 409 `ENCHAINEMENT_NON_DECLARE`, 403 `NON_LEADER`, 409 `PARTIE_TERMINEE` (lobby ou partie finie),
     * 400 `VALIDATION`.
     */
    #[Route('/api/session/{sessionId}/epreuve', name: 'api_session_epreuve', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function epreuveSuivante(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $variante = $data['variante'] ?? null;
        if (!self::varianteValide($variante)) {
            return Refus::erreur('Variante invalide.', 'VALIDATION', 400);
        }

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLeLeader($sessionId, function (array $session, int $index) use ($sessionId, $data, $variante): JsonResponse {
            if (Deroulement::echue($session, $this->horloge->maintenant())) {
                $session = $this->enregistrement->enregistrer($sessionId, Deroulement::terminer($session, $this->horloge->maintenant()));
            }
            if (Deroulement::enCours($session)) {
                return Refus::erreur('L\'épreuve en cours n\'est pas terminée.', 'EPREUVE_EN_COURS', 409);
            }
            $emetteur = LecturePartie::nomDuJoueur($session, $index); // avant : les rangs changent si un joueur sorti est retiré (#609)
            $suite = $this->lancerEpreuve($session, $data['epreuve'] ?? null, $variante);
            if ($suite instanceof JsonResponse) {
                return $suite;
            }
            $suite = self::repartir($suite, $this->configurations->resoudre($suite));
            $suite = $this->enregistrement->enregistrer($sessionId, $suite);
            $this->canal->publierEtat($sessionId, $suite, $emetteur);

            return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($suite)]);
        }));
    }

    /**
     * Fin de la partie demandée par le leader (#467, épreuves enchaînées) : l'épreuve en cours est terminée d'abord (le
     * serveur décide du résultat), puis la partie passe à `finished`. → `{ status, session }`. Erreurs : 409
     * `ENCHAINEMENT_NON_DECLARE` (sans enchaînement, la fin de l'épreuve termine la partie), 403 `NON_LEADER`, 409
     * `PARTIE_TERMINEE`.
     */
    #[Route('/api/session/{sessionId}/terminer', name: 'api_session_terminer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function terminerPartie(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->parLeLeader($sessionId, function (array $session, int $index) use ($sessionId): JsonResponse {
            $session = Enchainement::terminerPartie($session, $this->horloge->maintenant());
            $session = $this->enregistrement->enregistrer($sessionId, $session);
            $this->canal->publierEtat($sessionId, $session, LecturePartie::nomDuJoueur($session, $index));

            return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($session)]);
        }));
    }

    /**
     * Contrôles communs des actions du leader sur une partie qui enchaîne ses épreuves (#467) : joueur identifié, partie
     * existante et en cours, enchaînement déclaré, appelant joueur et leader. L'action reçoit la partie et le rang du leader.
     *
     * @param callable(array, int): JsonResponse $action
     */
    private function parLeLeader(string $sessionId, callable $action): JsonResponse
    {
        $acces = $this->acces->joueur($sessionId);
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $index] = $acces;
        if (!Enchainement::actif($session)) {
            return Refus::erreur('Ce jeu n\'enchaîne pas ses épreuves : la fin de l\'épreuve termine la partie.', 'ENCHAINEMENT_NON_DECLARE', 409);
        }
        if ('playing' !== ($session['status'] ?? null) || LecturePartie::estFinie($session)) {
            return Refus::erreur('La partie n\'est pas en cours.', 'PARTIE_TERMINEE', 409);
        }
        if (($session['leader'] ?? null) !== $session['players'][$index]['name']) {
            return Refus::erreur('Seul le leader du groupe peut faire cette action.', 'NON_LEADER', 403);
        }

        return $action($session, $index);
    }

    /** Éléments et règles de l'épreuve `$cle` de la configuration de la partie, ou null. */
    private function epreuve(array $session, string $cle): ?array
    {
        $partie = $this->configurations->resoudre($session);

        return null !== $partie ? Regles::resoudre($partie['schema'], $partie['config'], $cle) : null;
    }

    /**
     * Épreuve : la réponse d'un joueur est-elle juste ? Le secret ne quitte jamais le serveur.
     *
     * Corps `{ reponse, element? }` : `element` vise un élément (rang) ; sans lui, la réponse vaut pour n'importe quel
     * élément, sauf quand chaque joueur a ses propres essais ou son propre temps par élément (#590,
     * `Verdict::elementRequis()`) : 400 `VALIDATION`, rien n'est compté. → `{ juste, deja, index, revele, session }` :
     * `index` = élément trouvé ; `revele` = champs publics de l'élément (`x-navinum.revele`), donnés une fois l'élément
     * réglé pour le joueur (trouvé, ou essais épuisés). Une épreuve partagée les révèle à tout le groupe (publication
     * `partie.etat`).
     *
     * Élément conjoint (#258, `x-navinum.epreuve.conjoint`) : une bonne réponse n'est qu'une **activation** tant que
     * le nombre de joueurs requis n'est pas atteint dans la fenêtre : `juste: true`, `revele: null`, `attente: { index,
     * joueur, prets, requis, joueurs, compte, expire }`, publiée au groupe (`epreuve.attente`) ; la dernière activation trouve
     * l'élément (réponse habituelle, avec `attente`).
     *
     * Temps limité par élément (#586, `x-navinum.epreuve.limite`, voir `Limite`) : réponse arrivée
     * après le temps et la tolérance : 409 `TEMPS_ECOULE` `{ error, code, index, revele, session }`, l'élément
     * est réglé sans point, comme avec `reponse: null` (temps écoulé dit par le jeu, jamais refusé). Élément que le
     * joueur n'a pas commencé (`/commencer`) : 409 `ELEMENT_NON_COMMENCE`, rien ne change.
     *
     * Activité (#850, `x-navinum.epreuve.activite`, voir `Activite`) : `reponse: true` dit que le joueur l'a réussie. Refusée, sans
     * rien changer, si un élément d'avant n'est pas réglé (409 `VERROUILLE`), si aucun essai n'a commencé (409
     * `ELEMENT_NON_COMMENCE`) ou s'il a duré trop peu (409 `TROP_TOT` `{ error, code, attendre }`, ms).
     */
    #[Route('/api/session/{sessionId}/verifier', name: 'api_session_verifier', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function verifier(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $cible = $data['element'] ?? null;
            if (null !== $cible && (!\is_int($cible) || !isset($elements[$cible]) || !Tirage::joue($session, $cible))) {
                return self::elementInconnu();
            }
            if (null === $cible && Verdict::elementRequis($session)) {
                return Refus::erreur('Dans cette épreuve, chaque réponse doit indiquer son élément.', 'VALIDATION', 400);
            }
            $verrouilles = Dependances::verrouilles($session, $joueur);
            if (null !== $cible && \in_array($cible, $verrouilles, true)) {
                return self::elementVerrouille();
            }
            $activite = null !== $cible && Activite::est($session, $cible);
            if ($activite && !Verdict::resolu($session, $joueur, $cible)) {
                $refus = $this->activiteRefusee($session, $joueur, $cible, $data['reponse'] ?? null);
                if (null !== $refus) {
                    return $refus;
                }
            }
            if (null !== $cible && !$activite && Limite::active($session)) {
                $refus = $this->dansLeTemps($sessionId, $session, $joueur, $cible, $elements, $data['reponse'] ?? null);
                if (null !== $refus) {
                    return $refus;
                }
            }
            $trouve = $activite
                ? (true === ($data['reponse'] ?? null) ? $cible : null)
                : Verdict::chercher($elements, $data['reponse'] ?? null, $cible, [...$verrouilles, ...self::nonTires($session, $elements), ...Activite::rangs($session)]);
            $attente = null;
            if (null !== $trouve && null !== Conjoint::requisConjoint($session, $trouve) && !Verdict::resolu($session, $joueur, $trouve)) {
                // Élément conjoint (#258) : trouvé seulement quand assez de joueurs l'ont activé dans la fenêtre
                $a = Conjoint::activer($session, $joueur, $trouve, $this->horloge->maintenant());
                $session = $a['session'];
                $attente = $a['attente'];
                if (!$a['complet']) {
                    $reponse = $this->enregistrement->repondre($sessionId, $session, [
                        'juste' => true, 'deja' => false, 'index' => $trouve, 'revele' => null, 'debloques' => [], 'attente' => $attente,
                    ]);
                    $this->canal->publier($sessionId, $session, 'epreuve.attente', $attente, LecturePartie::nomDuJoueur($session, $joueur));

                    return $reponse;
                }
            }
            $index = $trouve ?? $cible;
            $revele = null !== $index ? Verification::revele($elements[$index]['schema'], $elements[$index]['element']) : [];
            $r = Verdict::jouer($session, $joueur, $cible, $trouve, $revele, $this->horloge->maintenant());
            if (null !== $attente) {
                // Qui a actionné l'élément conjoint (#283, indice de coopération), avant que l'attente ne s'efface
                $r['session'] = Conjoint::noterParticipants($r['session'], $trouve, $attente['joueurs']);
                $this->canal->publier($sessionId, $session, 'epreuve.attente', $attente, LecturePartie::nomDuJoueur($session, $joueur));
            }

            return $this->enregistrement->repondre($sessionId, $r['session'], [
                'juste' => null !== $trouve,
                'deja' => $r['deja'],
                'index' => $trouve,
                'revele' => $r['resolu'] || $r['deja'] ? (object) $revele : null,
                // Éléments que cette réponse ouvre pour le joueur (#256)
                'debloques' => array_values(array_diff($verrouilles, Dependances::verrouilles($r['session'], $joueur))),
            ] + (null !== $attente ? ['attente' => $attente] : []));
        }));
    }

    /** Activité (#850) : le refus d'une réussite que le serveur sait impossible, sinon null. Un essai perdu n'est jamais refusé à son tour. */
    private function activiteRefusee(array $session, int $joueur, int $element, mixed $reponse): ?JsonResponse
    {
        if (!Activite::aSonTour($session, $joueur, $element)) {
            return self::elementVerrouille();
        }
        if (true !== $reponse) {
            return null;
        }
        $attente = Activite::attente($session, $joueur, $element, $this->horloge->maintenant());
        if (null === $attente) {
            return Refus::erreur('Cet élément n\'a pas encore commencé pour ce joueur.', 'ELEMENT_NON_COMMENCE', 409);
        }

        return $attente > 0
            ? new JsonResponse(['error' => 'Réussite trop rapide : elle n\'est pas encore acceptée.', 'code' => 'TROP_TOT', 'attendre' => $attente], 409)
            : null;
    }

    /**
     * Épreuve au temps limité par élément (#586) : null si la réponse peut être vérifiée ; sinon la réponse à rendre
     * (élément réglé sans réponse, ou erreur). Un élément déjà réglé suit le chemin habituel (`deja`).
     */
    private function dansLeTemps(string $sessionId, array $session, int $joueur, int $cible, array $elements, mixed $reponse): ?JsonResponse
    {
        $regle = Verdict::resolu($session, $joueur, $cible);
        $revele = (object) Verification::revele($elements[$cible]['schema'], $elements[$cible]['element']);
        $refus = ['error' => 'Temps écoulé : cette réponse n\'est pas prise en compte.', 'code' => 'TEMPS_ECOULE', 'index' => $cible, 'revele' => $revele];
        if ($regle) {
            // Même réponse envoyée deux fois (réseau) : même erreur, sans rien recompter
            return null !== $reponse && Limite::horsDelai($session, $joueur, $cible)
                ? new JsonResponse($refus + ['session' => LecturePartie::publique($session)], 409)
                : null;
        }
        $maintenant = $this->horloge->maintenant();
        if (null === $reponse) {
            $verrouilles = Dependances::verrouilles($session, $joueur);
            $session = Limite::regler($session, $joueur, $cible, false, $maintenant);

            return $this->enregistrement->repondre($sessionId, $session, [
                'juste' => false, 'deja' => false, 'index' => null, 'revele' => $revele,
                'debloques' => array_values(array_diff($verrouilles, Dependances::verrouilles($session, $joueur))),
            ]);
        }
        if (!Limite::commence($session, $joueur, $cible)) {
            return Refus::erreur('Cet élément n\'a pas encore commencé pour ce joueur.', 'ELEMENT_NON_COMMENCE', 409);
        }
        if (!Limite::depassee($session, $joueur, $cible, $maintenant)) {
            return null;
        }

        return $this->enregistrement->repondre($sessionId, Limite::regler($session, $joueur, $cible, true, $maintenant), $refus)->setStatusCode(409);
    }

    /**
     * Épreuve : indice, compté au joueur (`indices`). Deux formes :
     * - **texte** (#259) : corps `{ element }`, élément qui porte des indices texte secrets (`Indices::indicesTexte()`)
     *   → `{ indice: { texte, rang, reste, index }, session }` (`rang` : 1 pour le premier) ; 409 `CONFLIT` quand il
     *   n'en reste plus. Indices d'équipe : publiés au groupe (`epreuve.indices`, publication `partie.etat`) ;
     * - **zone** (comparateur `zone`) : zone élargie autour d'un élément pas encore réglé (le visé, sinon le premier)
     *   → `{ indice: { x, y, r, index }, session }`.
     * Sans `element` : zone élargie si possible, sinon le texte suivant du premier élément non réglé qui en a encore.
     * Élément verrouillé : 409 `VERROUILLE` ; élément déjà réglé ou sans indice : 409 `CONFLIT`.
     */
    #[Route('/api/session/{sessionId}/indice', name: 'api_session_indice', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function indice(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data, array $regles) use ($sessionId): JsonResponse {
            $cible = $data['element'] ?? null;
            if (null !== $cible && (!\is_int($cible) || !isset($elements[$cible]) || !Tirage::joue($session, $cible))) {
                return self::elementInconnu();
            }
            $verrouilles = Dependances::verrouilles($session, $joueur);
            if (null !== $cible && \in_array($cible, $verrouilles, true)) {
                return self::elementVerrouille();
            }
            $exclus = [...Verdict::resolus($session, $joueur), ...$verrouilles, ...self::nonTires($session, $elements)];
            $textes = $regles['indices']['textes'] ?? [];
            $candidats = null !== $cible ? [$cible] : array_keys($elements);
            // Zone élargie d'abord (comportement d'origine), puis indices texte
            foreach ($candidats as $i) {
                $zone = \in_array($i, $exclus, true) ? null : Verification::indice($elements[$i]['schema'], $elements[$i]['valeur']);
                if (null !== $zone && (null === $cible || !isset($textes[$i]))) {
                    return $this->enregistrement->repondre($sessionId, Indices::compterIndice($session, $joueur), ['indice' => $zone + ['index' => $i]]);
                }
            }
            foreach ($candidats as $i) {
                if (\in_array($i, $exclus, true) || !isset($textes[$i])) {
                    continue;
                }
                $r = Indices::indiceTexte($session, $joueur, $i, $textes[$i], (bool) ($regles['indices']['equipe'] ?? false), $this->horloge->maintenant());
                if (null !== $r) {
                    return $this->enregistrement->repondre($sessionId, $r['session'], ['indice' => $r['indice']]);
                }
                if (null !== $cible) {
                    return Refus::erreur('Plus d\'indice pour cet élément.', 'CONFLIT', 409);
                }
            }

            return Refus::erreur('Aucun indice disponible pour cette partie.', 'CONFLIT', 409);
        }));
    }

    /**
     * Épreuve : le joueur **passe** des éléments (#345, règle `x-navinum.epreuve.passer`) : ils sont réglés sans point,
     * pour tout le groupe dans une épreuve partagée (`epreuve.passes`), sinon pour lui seul. Corps `{ elements: [rangs] }`
     * → `{ passes, revele, session }` : `passes` = éléments réglés par cet appel (ceux déjà réglés sont ignorés),
     * `revele` = rang → champs publics de chaque élément passé (`x-navinum.revele`). L'épreuve se termine quand tous
     * les éléments joués sont trouvés ou passés. Option absente : 409 `CONFLIT` ; rang hors de la partie (non tiré,
     * inconnu) : 400 `VALIDATION` ; élément verrouillé : 409 `VERROUILLE`. Une activité (#850) se passe toujours, même sans
     * l'option, dès que les éléments d'avant sont réglés (sinon 409 `VERROUILLE`).
     */
    #[Route('/api/session/{sessionId}/passer', name: 'api_session_passer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function passer(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $rangs = $data['elements'] ?? null;
            $activites = Activite::rangs($session);
            $seulementActivites = \is_array($rangs) && [] !== $rangs && [] === array_filter($rangs, static fn (mixed $rang): bool => !\in_array($rang, $activites, true));
            if (true !== ($session['epreuve']['passer'] ?? false) && !$seulementActivites) {
                return Refus::erreur('Cette partie ne permet pas de passer un élément.', 'CONFLIT', 409);
            }
            if (!\is_array($rangs) || [] === $rangs || !array_is_list($rangs) || \count($rangs) > \count($elements)) {
                return Refus::erreur('Éléments à passer invalides : une liste de rangs est attendue.', 'VALIDATION', 400);
            }
            foreach ($rangs as $rang) {
                if (!\is_int($rang) || !isset($elements[$rang]) || !Tirage::joue($session, $rang)) {
                    return self::elementInconnu();
                }
            }
            if ([] !== array_intersect($rangs, Dependances::verrouilles($session, $joueur))) {
                return self::elementVerrouille();
            }
            foreach (array_intersect($rangs, $activites) as $rang) {
                if (!Activite::aSonTour($session, $joueur, $rang, $rangs)) {
                    return self::elementVerrouille();
                }
            }
            $reveles = [];
            foreach ($rangs as $rang) {
                $reveles[$rang] = Verification::revele($elements[$rang]['schema'], $elements[$rang]['element']);
            }
            $r = Verdict::passer($session, $joueur, $rangs, $reveles, $this->horloge->maintenant());

            return $this->enregistrement->repondre($sessionId, $r['session'], [
                'passes' => $r['passes'],
                'revele' => (object) array_map(static fn (array $revele): object => (object) $revele, array_intersect_key($reveles, array_flip($r['passes']))),
            ]);
        }));
    }

    /**
     * Épreuve : le joueur **commence** un élément (#566), au moment où le jeu le lui montre. Le serveur garde l'heure du
     * premier appel, par joueur et par élément ; les suivants (page rechargée) la rendent inchangée. Corps `{ element }`
     * → `{ element, debut, ecoule }` : `debut` en heure du serveur (ms), `ecoule` depuis ce début (ms, sans dépendre de
     * l'horloge de l'appareil). Rien n'est publié au groupe. Élément hors de la partie : 400 `VALIDATION` ; verrouillé :
     * 409 `VERROUILLE`. Activité (#850) : chaque appel est un nouvel essai, qui repart de zéro ; 409 `VERROUILLE` si un élément
     * d'avant n'est pas réglé.
     */
    #[Route('/api/session/{sessionId}/commencer', name: 'api_session_commencer', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function commencer(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)

        return $this->sessions->sousVerrou($sessionId, fn () => $this->avecEpreuve($sessionId, $request, function (array $session, int $joueur, array $elements, array $data) use ($sessionId): JsonResponse {
            $element = $data['element'] ?? null;
            if (!\is_int($element) || !isset($elements[$element]) || !Tirage::joue($session, $element)) {
                return self::elementInconnu();
            }
            if (\in_array($element, Dependances::verrouilles($session, $joueur), true)
                || (Activite::est($session, $element) && !Activite::aSonTour($session, $joueur, $element))) {
                return self::elementVerrouille();
            }
            $maintenant = $this->horloge->maintenant();
            $r = Deroulement::commencer($session, $joueur, $element, $maintenant);
            if ($r['nouveau']) {
                $this->enregistrement->enregistrer($sessionId, $r['session']);
            }

            return new JsonResponse(['element' => $element, 'debut' => $r['debut'], 'ecoule' => max(0, $maintenant - $r['debut'])]);
        }));
    }

    /**
     * Rangs des éléments que le tirage (#345) a laissés hors de la partie : jamais désignés par une réponse ni un indice.
     *
     * @return list<int>
     */
    private static function nonTires(array $session, array $elements): array
    {
        $joues = Tirage::joues($session);

        return null === $joues ? [] : array_values(array_diff(array_keys($elements), $joues));
    }

    /**
     * Épreuve : à l'échéance, n'importe quel joueur demande la fin (idempotent) ; le serveur décide du résultat. Avant
     * l'échéance, l'état courant est renvoyé sans changement.
     */
    #[Route('/api/session/{sessionId}/fin', name: 'api_session_fin', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function fin(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        if (null === $this->acces->visiteurId()) {
            return Refus::nonIdentifie();
        }

        return $this->sessions->sousVerrou($sessionId, function () use ($sessionId): JsonResponse {
            $acces = $this->acces->joueur($sessionId);
            if ($acces instanceof JsonResponse) {
                return $acces;
            }
            [$session] = $acces;
            if (Deroulement::echue($session, $this->horloge->maintenant())) {
                return $this->enregistrement->repondre($sessionId, Deroulement::terminer($session, $this->horloge->maintenant()), []);
            }

            return new JsonResponse(['session' => LecturePartie::publique($session)]);
        });
    }

    /**
     * Contrôles communs des actions d'une épreuve, puis l'action. Une partie échue est terminée d'abord.
     *
     * @param callable(array, int, list<array{schema: array, valeur: mixed, element: mixed}>, array, array): JsonResponse $action
     */
    private function avecEpreuve(string $sessionId, Request $request, callable $action): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];
        $acces = $this->acces->joueur($sessionId, 'Seuls les joueurs du groupe peuvent jouer cette partie.');
        if ($acces instanceof JsonResponse) {
            return $acces;
        }
        [$session, $joueur] = $acces;
        if (Deroulement::echue($session, $this->horloge->maintenant())) {
            $this->enregistrement->repondre($sessionId, Deroulement::terminer($session, $this->horloge->maintenant()), []);

            return Refus::erreur('Temps écoulé : la partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        if (!isset($session['epreuve'])) {
            return Refus::erreur('Cette partie n\'a rien à trouver.', 'CONFLIT', 409);
        }
        if (!Deroulement::enCours($session)) {
            return Refus::erreur('La partie est terminée.', 'PARTIE_TERMINEE', 409);
        }
        $epreuve = $this->epreuve($session, (string) $session['epreuve']['cle']);
        if (null === $epreuve) {
            return Refus::erreur('Configuration de la partie introuvable.', 'CONFLIT', 409);
        }

        return $action($session, $joueur, $epreuve['elements'], $data, $epreuve['regles']);
    }

    #[Route('/api/session/{sessionId}/score', name: 'api_session_score', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function updateScore(string $sessionId, Request $request): JsonResponse
    {
        $sessionId = $this->acces->cle($sessionId, $request); // partie = interactif + nom du groupe (#146)
        return $this->sessions->sousVerrou($sessionId, fn () => $this->marquer($sessionId, $request));
    }

    private function marquer(string $sessionId, Request $request): JsonResponse
    {
        $data = json_decode($request->getContent(), true);
        $score = $data['score'] ?? null;
        $visiteur = $this->acces->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }

        $session = $this->sessions->get($sessionId);
        if (!$session) {
            return Refus::introuvable();
        }

        // Score plausible uniquement : partie en cours, joueur du groupe, +1 au plus par appel
        // (une bonne réponse à la fois ; renvoyer le même score est sans effet)
        if (isset($session['epreuve'])) {
            return Refus::erreur('Score refusé : le serveur compte lui-même les éléments trouvés de cette partie.', 'SCORE_REFUSE', 409);
        }
        if (!\is_int($score) || 'playing' !== ($session['status'] ?? null)) {
            return Refus::erreur('Score refusé : aucune partie en cours ou score invalide.', 'SCORE_REFUSE', 409);
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        // Au nom d'un bot (#332) : joueur du groupe qui pilote ce bot seulement
        $liste = 'players';
        if (\is_array($data) && \array_key_exists('bot', $data)) {
            if (null === $index) {
                return Refus::nonJoueur();
            }
            $liste = 'bots';
            $index = Bots::index($session, $data['bot']);
            if (null === $index || !Bots::pilote($session, $index, $visiteur)) {
                return Refus::bot();
            }
        }
        $current = null === $index ? null : (int) ($session[$liste][$index]['score'] ?? 0);
        if (null === $current || $score < $current || $score > $current + 1) {
            return Refus::erreur('Score refusé : il ne peut augmenter que d\'un point par bonne réponse.', 'SCORE_REFUSE', 409);
        }
        $session[$liste][$index]['score'] = $score;
        $session = $this->enregistrement->enregistrer($sessionId, $session);
        $this->canal->publierEtat($sessionId, $session, \is_string($session[$liste][$index]['name'] ?? null) ? $session[$liste][$index]['name'] : null);

        return new JsonResponse(['status' => 'ok', 'session' => LecturePartie::publique($session)]);
    }
}
