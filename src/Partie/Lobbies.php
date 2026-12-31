<?php

namespace App\Partie;

use App\Repository\LaunchTokenRepository;

/**
 * Ouverture d'un lobby : état de départ d'une partie, pour un joueur qui crée ou rouvre un groupe (API des sessions) ou
 * pour un rendez-vous programmé (#501), qui attend son premier joueur. Rien n'est enregistré ici.
 */
final class Lobbies
{
    public function __construct(
        private readonly ConfigurationPartie $configurations,
        private readonly Signaux $signaux,
        private readonly LaunchTokenRepository $launchTokens,
        private readonly Parties $parties,
    ) {
    }

    /**
     * Nouveau lobby dont `$hote`, le joueur qui arrive, est l'hôte (leader). `$groupe` porte ce qui reste d'une partie à
     * l'autre dans le même groupe : identifiant, nom, confidentialité, code, interactif, options, joueurs exclus. Le nombre
     * maximum de joueurs et la source de la configuration viennent du lancement du joueur, sinon de la partie précédente.
     *
     * @param array<string, mixed>|null $hote Joueur, ou null : lobby sans hôte d'un rendez-vous ({@see sansHote()})
     * @param array<string, mixed>      $data `launchToken` et `interactif` : d'où vient le joueur
     *
     * @return array<string, mixed>
     */
    public function nouveau(array $groupe, ?array $hote, array $data): array
    {
        $jeton = $data['launchToken'] ?? null;
        $lancement = \is_string($jeton) && '' !== $jeton;
        $source = $this->configurations->source($jeton, $data['interactif'] ?? null) ?? $groupe['source'] ?? null;
        // Places (#426) : du lancement du joueur, sinon celles de la partie précédente du groupe
        $places = $lancement || !isset($groupe['maxPlayers'])
            ? $this->places($jeton, $source)
            : ['max' => $groupe['maxPlayers'], 'min' => $groupe['minPlayers'] ?? 1, 'seul' => $groupe['seul'] ?? false];
        // Lieu (#498) : étape et exposition du lancement du joueur, sinon celles de la partie précédente du groupe
        $lieu = $lancement ? $this->configurations->lieu($jeton) : ['etape' => $groupe['etape'] ?? null, 'exposition' => $groupe['exposition'] ?? null];

        // Niveau de difficulté (#571) : celui par défaut du placement ; rien si l'interactif ne déclare pas de niveaux
        $niveaux = $this->configurations->difficultes($source);

        return [
            'id' => $groupe['id'],
            'nom' => $groupe['nom'] ?? $groupe['id'],
            'prive' => (bool) ($groupe['prive'] ?? false),
            'code' => $groupe['code'] ?? Invitation::codeLibre($this->parties->codePris(...)),
            'interactif' => $groupe['interactif'] ?? null,
            'rfidGroupeName' => $groupe['rfidGroupeName'] ?? null,
            'leader' => $hote['name'] ?? null, // le joueur qui ouvre le lobby en est l'hôte
            'status' => 'lobby',
            'maxPlayers' => $places['max'],
            // Joueurs nécessaires pour lancer, et partie d'un seul joueur permise (#426, `x-navinum.joueurs`)
            'minPlayers' => $places['min'],
            'seul' => $places['seul'],
            // D'où vient la configuration (secrets compris) : lancement ou interactif, jamais le jeton lui-même
            'source' => $source,
            // Signaux éphémères (#255) : intervalle minimal entre deux signaux d'un joueur (ms), connu des joueurs
            'signaux' => ['intervalle' => $this->signaux->intervalle($this->configurations->intervalleSignaux($source))],
            // Retour d'un joueur parti en pleine partie (#276) : délai en secondes, connu des joueurs
            'retour' => ['delai' => Retour::delai($this->configurations->delaiRetour($source))]
                + (null === ($seul = $this->configurations->delaiRetourSeul($source)) ? [] : ['delaiSeul' => $seul]) // #809
                + (null === ($equipe = $this->configurations->delaiRetourEquipe($source)) ? [] : ['equipe' => $equipe]), // #842
            // Messages vocaux (#265) : permis ou non, durée maximale (s), connus des joueurs (recalculés à chaque envoi)
            'vocal' => $this->configurations->vocal($source),
            // Épreuves enchaînées dans la même partie (#467, `x-navinum.partie.enchainement`), connu des joueurs
            'enchainement' => $this->configurations->enchainement($source),
            'variante' => null,
            'options' => $groupe['options'] ?? null,
            'exclus' => $groupe['exclus'] ?? [],
            'exclusions' => $groupe['exclusions'] ?? [],
            'players' => null === $hote ? [] : [$hote],
            // Parties ouvertes (#498) : lieu du lancement (lien de la liste), interrupteur éteint, dernier état annoncé
            'etape' => $lieu['etape'],
            'exposition' => $lieu['exposition'],
            'ouverte' => null,
            'ouverteAnnoncee' => true === ($groupe['ouverteAnnoncee'] ?? false),
            'createdAt' => time(),
            'lastUpdate' => time(),
        ] + (null === $niveaux ? [] : ['difficulte' => ['id' => $niveaux['defaut'], 'figee' => false]]);
    }

    /**
     * Lobby d'un rendez-vous qui attend (de nouveau) son premier joueur : même groupe, même étape, mêmes places, ouvert
     * aux autres visiteurs ; plus rien de ses joueurs d'avant (hôte, options, exclusions).
     *
     * @param array<string, mixed> $session Partie du rendez-vous, avec `rendezVous`
     *
     * @return array<string, mixed>
     */
    public function sansHote(array $session): array
    {
        $garde = array_flip(['id', 'nom', 'prive', 'code', 'interactif', 'maxPlayers', 'minPlayers', 'seul', 'source', 'etape', 'exposition', 'ouverteAnnoncee']);
        $lobby = $this->nouveau(array_intersect_key($session, $garde), null, []);
        $lobby['rendezVous'] = $session['rendezVous'];
        $lobby['ouverte'] = $session['ouverte'] ?? null;

        return PartiesOuvertes::ouvrir($lobby, time());
    }

    /**
     * Places de la partie (#426, {@see Places}) : minimum, maximum et « jouer seul » déclarés par l'interactif
     * (`x-navinum.joueurs`), maximum réduit par `joueursMax` de la configuration du lancement (jeton `?nv=` transmis par
     * l'interactif, configuration fixée côté serveur).
     *
     * @return array{min: int, max: int, seul: bool}
     */
    private function places(mixed $launchToken, ?array $source): array
    {
        $configure = null;
        if (\is_string($launchToken) && '' !== $launchToken && \strlen($launchToken) <= 128) {
            $token = $this->launchTokens->findOneByToken($launchToken);
            if (null !== $token && !$token->isExpired()) {
                $configure = $token->getConfig()['joueursMax'] ?? null;
            }
        }

        return Places::reglees($this->configurations->placesDeclarees($source), $configure);
    }
}
