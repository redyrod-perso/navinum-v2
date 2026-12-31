/* Jamais bloquant : après `avant` essais perdus de suite, le joueur peut passer (0 : jamais proposé). Une réussite repart de zéro. `deja` : essais
   déjà perdus avant cette page (rechargée). */
export function compterEssais(avant, deja = 0) {
    let perdus = Math.max(0, deja);
    return {
        noter(gagne) { perdus = gagne ? 0 : perdus + 1; },
        peutPasser: () => avant > 0 && perdus >= avant,
        get perdus() { return perdus; },
    };
}
