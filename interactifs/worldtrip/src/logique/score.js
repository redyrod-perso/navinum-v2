/*
 * Capsule des compteurs du HUD (#513) : ce qui a augmenté d'un état à l'autre (« +1 » animé, annonce aux lecteurs
 * d'écran). Sans DOM (testé par `npm test`).
 */

const NOMS = { objets: ['objet', 'objets'], xp: ['XP', 'XP'], monuments: ['monument', 'monuments'] };

/**
 * `avant` et `apres` : { objets: { faites, total }, xp, monuments: { faites, total } } (avant : null au premier
 * affichage, rien n'augmente). Rend [{ cle, gain, texte }] des compteurs qui ont augmenté, texte lu compris
 * (« +1 objet : 3 sur 6 », « +40 XP : 180 au total »). Une baisse ou un autre total (nouvelle destination) ne compte pas.
 */
export function gainsDuScore(avant, apres) {
    if (!avant) return [];
    const valeur = (c) => (typeof c === 'number' ? { faites: c, total: null } : c);
    return Object.keys(NOMS).flatMap((cle) => {
        const a = valeur(avant[cle]);
        const b = valeur(apres[cle]);
        const gain = b.faites - a.faites;
        if (!(gain > 0) || a.total !== b.total) return [];
        const nom = NOMS[cle][gain > 1 ? 1 : 0];
        const texte = b.total == null ? `+${gain} ${nom} : ${b.faites} au total` : `+${gain} ${nom} : ${b.faites} sur ${b.total}`;
        return [{ cle, gain, texte }];
    });
}
