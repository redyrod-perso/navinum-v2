/*
 * L'écran pendant le tour d'arrivée (#828), sans DOM (testé par `npm test`) : ses blocs sont cachés tant que la caméra tourne, puis apparaissent en
 * fondu. Un geste passe le tour : ils sont là aussitôt, sans attendre que la caméra revienne derrière le joueur.
 */

/**
 * `pas({ tour, geste, panneau })`, à chaque image : `tour` (drone.js) pas encore fini, `geste` du joueur, `panneau` ouvert devant la ville. Rend
 * { cache, fondu, geste }, ces deux-là vrais une seule fois, à l'image où ils reviennent : `fondu`, d'eux-mêmes ; `geste`, le joueur a passé le tour.
 */
export function ecranDuTour() {
    let commence = false;
    let passe = false;
    let cache = false;
    return {
        pas({ tour, geste = false, panneau = false }) {
            if (tour && !panneau) commence = true; // le tour attend la fin d'un panneau ouvert à l'arrivée
            if (tour && commence && (geste || panneau)) passe = true;
            const avant = cache;
            cache = tour && !passe;
            const revient = avant && !cache;
            return { cache, fondu: revient && !passe, geste: revient && passe };
        },
    };
}
