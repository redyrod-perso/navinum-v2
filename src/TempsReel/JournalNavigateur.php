<?php

namespace App\TempsReel;

/**
 * Journal du navigateur (#425, partie 2) : lot d'événements notés par la librairie (connexions au hub, relectures,
 * page cachée ou revenue, repères d'un jeu), envoyé à `POST /api/session/{id}/journal` et écrit dans le canal
 * `temps_reel` par {@see JournalTempsReel}.
 *
 * Un lot est `{ evenements: [{ evenement, date, donnees? }] }` :
 * - `evenement` : nom court (MOTIF_EVENEMENT), ex. `connexion.ouverte`, `manche.depart` ;
 * - `date` : heure de l'événement en millisecondes, horloge commune (`api.horloge`) ; hors de la fenêtre admise
 *   (FENETRE_PASSE avant, FENETRE_FUTUR après l'heure du serveur), l'heure de réception la remplace (`decale`) ;
 * - `donnees` : objet libre, TAILLE_DONNEES octets au plus en JSON (sinon l'événement est gardé sans elles,
 *   `tronque`).
 *
 * Le lot entier est refusé s'il n'a pas cette forme ou dépasse MAX_EVENEMENTS ; un événement mal nommé est ignoré.
 */
final class JournalNavigateur
{
    public const MAX_EVENEMENTS = 50;
    public const TAILLE_DONNEES = 512;
    /** Taille maximale du corps de la requête (octets), contrôlée avant décodage */
    public const TAILLE_CORPS = 32768;
    public const MOTIF_EVENEMENT = '/^[a-z][a-z0-9._-]{0,47}$/';
    /** Un événement peut avoir attendu dans le tampon du navigateur (page en veille) : 15 minutes admises */
    public const FENETRE_PASSE = 900_000;
    public const FENETRE_FUTUR = 60_000;

    /**
     * Événements valides d'un lot décodé, prêts pour le journal.
     *
     * @param int $maintenant Heure du serveur en millisecondes
     *
     * @return list<array<string, mixed>>|string Événements (`evenement`, `date`, et `donnees`, `decale`, `tronque`
     *                                          selon le cas), ou message d'erreur si le lot est refusé
     */
    public static function evenements(mixed $corps, int $maintenant): array|string
    {
        $liste = \is_array($corps) ? ($corps['evenements'] ?? null) : null;
        if (!\is_array($liste) || !array_is_list($liste)) {
            return 'Lot attendu : { evenements: [ … ] }.';
        }
        if (\count($liste) > self::MAX_EVENEMENTS) {
            return \sprintf('%d événements au plus par envoi.', self::MAX_EVENEMENTS);
        }
        $evenements = [];
        foreach ($liste as $brut) {
            $nom = \is_array($brut) ? ($brut['evenement'] ?? null) : null;
            if (!\is_string($nom) || 1 !== preg_match(self::MOTIF_EVENEMENT, $nom)) {
                continue;
            }
            $date = $brut['date'] ?? null;
            $ligne = ['evenement' => $nom];
            if (!\is_int($date) || $date < $maintenant - self::FENETRE_PASSE || $date > $maintenant + self::FENETRE_FUTUR) {
                $date = $maintenant;
                $ligne['decale'] = true;
            }
            $ligne['date'] = self::iso($date);
            $donnees = $brut['donnees'] ?? null;
            if (\is_array($donnees) && [] !== $donnees) {
                $json = json_encode($donnees, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
                if (false !== $json && \strlen($json) <= self::TAILLE_DONNEES) {
                    $ligne['donnees'] = $donnees;
                } else {
                    $ligne['tronque'] = true;
                }
            }
            $evenements[] = $ligne;
        }

        return $evenements;
    }

    /** Date ISO 8601 en UTC (un horodatage est toujours lu en +00:00), à la milliseconde. */
    public static function iso(int $millisecondes): string
    {
        return \DateTimeImmutable::createFromFormat('U.v', \sprintf('%d.%03d', intdiv($millisecondes, 1000), $millisecondes % 1000))
            ->format('Y-m-d\TH:i:s.vP');
    }
}
