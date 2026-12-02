/*
 * Indices de l'équipe (#262) : ceux que chaque joueur détient (répartis par le serveur, `partie.onPart`), ceux qu'il a
 * partagés (`partie.partager` → `etat.partages`) et les indices progressifs demandés par l'équipe
 * (`partie.indice(rang)` → `etat.epreuve.indices`). Fonctions pures, testées par `npm test`.
 */

/** Énigme d'un élément réparti : son identifiant est un pointeur `/enigmes/<rang>/indicesRepartis/<i>`. */
export function enigmeDuPointeur(pointeur, enigmes) {
    const m = /^\/enigmes\/(\d+)\//.exec(String(pointeur || ''));
    return m ? enigmes.find((e) => e.rang === Number(m[1])) ?? null : null;
}

const texteDe = (valeur) => (typeof valeur === 'string' ? valeur : '');

/**
 * Mes indices : ma part, rattachée à son énigme, avec ce qui est déjà partagé (par moi ou par un autre joueur qui
 * détient la même information). Rangés par énigme, dans l'ordre de la mission.
 */
export function mesIndices(part, enigmes, partages = []) {
    const dejaPartages = new Set((partages || []).map((p) => p.element));
    return (part || [])
        .map((e) => ({ element: e.element, texte: texteDe(e.valeur), enigme: enigmeDuPointeur(e.element, enigmes), partage: dejaPartages.has(e.element) }))
        .filter((e) => e.texte)
        .sort((a, b) => (a.enigme?.rang ?? Infinity) - (b.enigme?.rang ?? Infinity));
}

/**
 * Indices de l'équipe, du plus ancien au plus récent : les indices partagés par les joueurs et les indices
 * progressifs demandés. `{ texte, joueur, enigme, source: 'partage' | 'indice', a }`.
 */
export function indicesEquipe(etat, enigmes) {
    const liste = (etat?.partages || []).map((p) => ({
        texte: texteDe(p.valeur), joueur: p.joueur ?? null, enigme: enigmeDuPointeur(p.element, enigmes), source: 'partage', a: p.a ?? 0,
    }));
    for (const [rang, textes] of Object.entries(etat?.epreuve?.indices || {})) {
        const enigme = enigmes.find((e) => e.rang === Number(rang)) ?? null;
        for (const i of textes) liste.push({ texte: texteDe(i.texte), joueur: i.joueur ?? null, enigme, source: 'indice', a: i.a ?? 0 });
    }
    return liste.filter((i) => i.texte).sort((a, b) => a.a - b.a);
}

/** Indices utiles pour une énigme : ma part et ce que l'équipe a partagé ou demandé pour elle. */
export function indicesPour(enigme, part, etat, enigmes) {
    return {
        miens: mesIndices(part, enigmes, etat?.partages).filter((i) => i.enigme?.rang === enigme.rang),
        equipe: indicesEquipe(etat, enigmes).filter((i) => i.enigme?.rang === enigme.rang),
    };
}
