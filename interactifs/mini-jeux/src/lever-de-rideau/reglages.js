/*
 * Réglages de « Lever de rideau » : valeurs par défaut (celles de la maquette validée) et mise en forme de ceux reçus.
 * Une valeur absente ou hors bornes ne bloque jamais le jeu.
 */
export const PERSONNAGES = {
    roi: { objet: 'couronne', pret: 'Le roi est prêt !' },
    arlequin: { objet: 'masque', pret: 'Arlequin est prêt !' },
    comedienne: { objet: 'eventail', pret: 'La comédienne est prête !' },
    danseuse: { objet: 'chaussons', pret: 'La danseuse est prête !' },
};
export const OBJETS = ['couronne', 'masque', 'eventail', 'chaussons'];

export const DEFAUTS = {
    titre: 'Lever de rideau',
    consigne: 'Le spectacle va commencer et, là-haut, Émile fait tout tomber ! Rattrape les costumes des quatre artistes. Gare aux sacs de sable !',
    anecdote: 'L’endroit caché au-dessus de la scène s’appelle les cintres. Des cordes, des treuils et des contrepoids aident les machinistes à y faire monter les décors.',
    duree: 50,
    vitesse: 1,
    objetsParArtiste: 3,
    reussite: 3,
    frequencePieges: 1,
    pieges: [{ image: '', message: 'Aïe ! Le sac de sable a fait tomber un costume.' }],
    artistes: Object.keys(PERSONNAGES).map((personnage) => ({ personnage })),
    decor: { image: '' },
};

/** Il tombe à peu près un objet par seconde, pas toujours le bon : au-delà d'un objet attendu toutes les 2,5 s, la partie serait trop dure. */
const SECONDES_PAR_OBJET = 2.5;

const nombre = (valeur, defaut, min, max) => {
    const n = valeur === null || valeur === '' ? NaN : Number(valeur);
    return Math.min(max, Math.max(min, Number.isFinite(n) ? n : defaut));
};
const texte = (valeur, defaut) => (typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : defaut);
const adresse = (valeur) => (typeof valeur === 'string' ? valeur : '');

export function normaliser(recus = {}) {
    const r = recus && typeof recus === 'object' ? recus : {};
    const artistes = (Array.isArray(r.artistes) ? r.artistes : [])
        .filter((a) => Object.hasOwn(PERSONNAGES, a?.personnage))
        .slice(0, 4);
    const retenus = (artistes.length ? artistes : DEFAUTS.artistes).map((a) => ({
        personnage: a.personnage,
        objet: OBJETS.includes(a.objet) ? a.objet : PERSONNAGES[a.personnage].objet,
        image: adresse(a.image),
        pret: texte(a.pret, PERSONNAGES[a.personnage].pret),
    }));
    const duree = nombre(r.duree, DEFAUTS.duree, 20, 120);
    const vitesse = nombre(r.vitesse, DEFAUTS.vitesse, 0.5, 1.5);
    const possibles = Math.max(1, Math.floor((duree * vitesse) / SECONDES_PAR_OBJET / retenus.length));
    return {
        titre: texte(r.titre, DEFAUTS.titre),
        consigne: texte(r.consigne, DEFAUTS.consigne),
        anecdote: texte(r.anecdote, DEFAUTS.anecdote),
        duree,
        vitesse,
        objetsParArtiste: Math.min(possibles, Math.round(nombre(r.objetsParArtiste, DEFAUTS.objetsParArtiste, 1, 3))),
        reussite: Math.min(retenus.length, Math.round(nombre(r.reussite, DEFAUTS.reussite, 1, 4))),
        frequencePieges: nombre(r.frequencePieges, DEFAUTS.frequencePieges, 0, 2),
        // Liste vide : aucun piège ne tombe
        pieges: (Array.isArray(r.pieges) ? r.pieges : DEFAUTS.pieges).slice(0, 3)
            .map((p) => ({ image: adresse(p?.image), message: texte(p?.message, 'Aïe !') })),
        artistes: retenus,
        decor: { image: adresse(r.decor?.image) },
    };
}
