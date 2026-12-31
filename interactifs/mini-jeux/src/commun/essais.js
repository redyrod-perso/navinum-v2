/* Jamais bloquant : après `avant` essais perdus de suite, le joueur peut passer (0 : jamais proposé). Une réussite repart de zéro. */
export function compterEssais(avant) {
    let perdus = 0;
    return {
        noter(gagne) { perdus = gagne ? 0 : perdus + 1; },
        peutPasser: () => avant > 0 && perdus >= avant,
        get perdus() { return perdus; },
    };
}
