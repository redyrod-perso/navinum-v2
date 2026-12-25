/**
 * Départ de la partie sur un réseau lent : les écrans communs se masquent dès « Jouer seul » ou « Lancer la partie », avant la
 * réponse du serveur. Sans ce message, la page reste vide. Retiré si la partie revient à la salle d'attente ou à l'accueil ;
 * remplacé avec le reste de la page par la première manche.
 *
 * @param {HTMLElement} app - Page du jeu (classe `dv-accueil-reseau` : les écrans communs l'occupent)
 * @param {boolean} montrer
 * @param {function(): HTMLElement} creer - Crée le message
 */
export function attenteDuDepart(app, montrer, creer) {
    const message = app.querySelector('.dv-attente');
    if (!montrer) message?.remove();
    else if (!message && app.classList.contains('dv-accueil-reseau')) app.append(creer());
}

/**
 * Joueur seul : le robot vient avec la réponse du serveur au départ. Sans robot au bout de `delai`, la partie commence quand même,
 * mais jamais tant que le départ n'a pas de réponse (il peut échouer).
 *
 * @param {{enCours: function(): boolean, sansReponse: function(): boolean, commencer: function(): void, delai?: number}} options
 * @returns {function(): void} Abandon
 */
export function attendreLeRobot({ enCours, sansReponse, commencer, delai = 3000 }) {
    let minuteur;
    const verifier = () => {
        if (!enCours()) return;
        if (sansReponse()) minuteur = setTimeout(verifier, 500);
        else commencer();
    };
    minuteur = setTimeout(verifier, delai);
    return () => clearTimeout(minuteur);
}
