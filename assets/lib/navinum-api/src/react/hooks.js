import { dessinerAvatar } from '../modules/avatar/Avatar.js';

/**
 * Couche React facultative : des hooks (de la logique, aucun design) au-dessus des modules.
 *
 * La librairie ne dépend pas de React : on lui passe l'instance de React de l'interactif.
 *
 * @example
 * const { usePartie, useJoueur, useGains } = NavinumAPI.creerHooksReact(React);
 * function Lobby({ partie }) {
 *     const etat = usePartie(partie);          // se met à jour à chaque changement
 *     return <p>{etat.joueurs.length} joueurs</p>;
 * }
 *
 * Avec le composant `Avatar` (#404) : `<Avatar reglages={joueur.avatarReglages} nom={joueur.pseudo} taille={40} />`.
 *
 * @param {Object} React - L'objet React de l'interactif (`useState`, `useEffect`, `createElement`)
 * @returns {{usePartie: function(Partie): EtatPartie, useJoueur: function(NavinumAPI): (Joueur|null),
 *            useGains: function(NavinumAPI): (Gains|null), Avatar: function({reglages: *, nom?: string, taille?: number})}}
 */
export function creerHooks(React) {
    const { useState, useEffect } = React;

    /** État d'une partie multijoueur ({@link Partie}), mis à jour à chaque changement. */
    function usePartie(partie) {
        const [etat, setEtat] = useState(() => partie.etat());
        useEffect(() => {
            setEtat(partie.etat());
            return partie.onChange(suivant => setEtat(suivant));
        }, [partie]);
        return etat;
    }

    /** Joueur connecté (`api.auth`), ou null. */
    function useJoueur(api) {
        const [joueur, setJoueur] = useState(() => api.auth.joueur());
        useEffect(() => api.auth.onChange(j => setJoueur(j)), [api]);
        return joueur;
    }

    /** Derniers gains reçus (`api.gamification`), ou null. */
    function useGains(api) {
        const [gains, setGains] = useState(null);
        useEffect(() => api.gamification.onGains(g => setGains(g)), [api]);
        return gains;
    }

    /** Avatar dessiné d'un joueur (#404) : `<span class="nv-avatar">` qui contient le SVG ({@link dessinerAvatar}). */
    function Avatar({ reglages, nom, taille }) {
        return React.createElement('span', { className: 'nv-avatar', dangerouslySetInnerHTML: { __html: dessinerAvatar(reglages, { nom, taille }) } });
    }

    return { usePartie, useJoueur, useGains, Avatar };
}

export default creerHooks;
