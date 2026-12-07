/*
 * Monde d'un entrepôt : grille fixe (blocs, échelles, zones), caisses et dockers. Règles de déplacement (section 2 des
 * règles du jeu) en fonctions pures : chaque action rend un nouveau monde, l'ancien n'est jamais modifié.
 *
 * Coordonnées : x de 0 (gauche) à LARGEUR - 1, y de 0 (haut) à HAUTEUR - 1. Hors de la grille : bloc.
 * Tuiles fixes : '.' vide, '#' plancher, 'B' brique, 'X' sol, 'H' échelle, 'z' zone.
 */

export const LARGEUR = 8;
export const HAUTEUR = 11;
/** Délai maximal entre les deux tentatives qui poussent une caisse lourde (ms, heure du serveur). */
export const DELAI_LOURDE = 1000;

const BLOCS = new Set(['#', 'B', 'X']);
const DIRECTIONS = { gauche: -1, droite: 1 };

/** Tuile fixe en (x, y) ; hors de la grille : 'X' (bloc). */
export function tuile(monde, x, y) {
    if (x < 0 || x >= LARGEUR || y < 0 || y >= HAUTEUR) return 'X';
    return monde.grille[y][x];
}

export function estBloc(monde, x, y) {
    return BLOCS.has(tuile(monde, x, y));
}

export function estEchelle(monde, x, y) {
    return tuile(monde, x, y) === 'H';
}

export function estZone(monde, x, y) {
    return tuile(monde, x, y) === 'z';
}

/** Caisse en (x, y), ou null. */
export function caisseEn(monde, x, y) {
    return monde.caisses.find(c => c.x === x && c.y === y) || null;
}

/** Une caisse peut-elle occuper (x, y) ? Ni bloc, ni échelle, ni autre caisse. */
export function librePourCaisse(monde, x, y) {
    return !estBloc(monde, x, y) && !estEchelle(monde, x, y) && !caisseEn(monde, x, y);
}

/** Un docker peut-il occuper (x, y) ? Ni bloc, ni caisse (les dockers se traversent). */
export function libreDocker(monde, x, y) {
    return !estBloc(monde, x, y) && !caisseEn(monde, x, y);
}

/** Appui d'une caisse en (x, y) : bloc, caisse ou échelle dessous. */
export function caisseAppuyee(monde, x, y) {
    return estBloc(monde, x, y + 1) || estEchelle(monde, x, y + 1) || Boolean(caisseEn(monde, x, y + 1));
}

/** Appui d'un docker en (x, y) : il est sur une échelle, ou bloc, caisse ou échelle dessous. */
export function dockerAppuye(monde, x, y) {
    return estEchelle(monde, x, y) || caisseAppuyee(monde, x, y);
}

/** Case où s'arrête un docker qui tombe depuis (x, y) (règle 3 : jusqu'au premier appui, arrêt sur une échelle). */
export function chuteDocker(monde, x, y) {
    let fin = y;
    while (!dockerAppuye(monde, x, fin) && libreDocker(monde, x, fin + 1)) fin++;
    return fin;
}

function copier(monde) {
    return { ...monde, caisses: monde.caisses.map(c => ({ ...c })), dockers: monde.dockers.map(d => ({ ...d })) };
}

/**
 * Gravité (règle 8) : les caisses non fixées sans appui tombent jusqu'au premier appui, de la plus basse à la plus
 * haute ; un docker dans la case d'arrivée d'une caisse est posé dessus ; puis les dockers sans appui tombent.
 * Modifie `monde` (copie de travail) et rend les chutes de caisses `[{ id, de, a }]`.
 */
function stabiliser(monde) {
    const chutes = [];
    const ordre = [...monde.caisses].sort((a, b) => b.y - a.y);
    for (const caisse of ordre) {
        if (caisse.fixee) continue;
        const de = { x: caisse.x, y: caisse.y };
        while (!caisseAppuyee(monde, caisse.x, caisse.y)) caisse.y++;
        if (caisse.y !== de.y) {
            chutes.push({ id: caisse.id, de, a: { x: caisse.x, y: caisse.y } });
            for (const docker of monde.dockers) {
                if (docker.x === caisse.x && docker.y === caisse.y) docker.y = caisse.y - 1;
            }
        }
    }
    for (const docker of monde.dockers) {
        // Un docker resté dans une caisse (cas limite) est posé dessus, puis tombe s'il n'a pas d'appui
        while (caisseEn(monde, docker.x, docker.y)) docker.y--;
        docker.y = chuteDocker(monde, docker.x, docker.y);
    }
    return chutes;
}

/**
 * Pas d'un docker en (x, y), sans pousser : ce que ferait l'action `sens`.
 * - `{ type: 'marche' | 'grimpe' | 'echelle', x, y }` : nouvelle position, chute comprise ;
 * - `{ type: 'poussee', caisse }` : l'action pousserait la caisse (normale, case derrière libre) ;
 * - `{ type: 'tentative', caisse }` : caisse lourde, case derrière libre (il faut deux dockers) ;
 * - null : rien ne se passe.
 */
export function pas(monde, x, y, sens) {
    if (sens === 'haut') {
        return estEchelle(monde, x, y) && libreDocker(monde, x, y - 1) ? { type: 'echelle', x, y: y - 1 } : null;
    }
    if (sens === 'bas') {
        if ((estEchelle(monde, x, y) || estEchelle(monde, x, y + 1)) && libreDocker(monde, x, y + 1)) {
            return { type: 'echelle', x, y: chuteDocker(monde, x, y + 1) };
        }
        return null;
    }
    const dx = DIRECTIONS[sens];
    if (!dx) return null;
    const tx = x + dx;
    const caisse = caisseEn(monde, tx, y);
    if (caisse && !caisse.fixee && librePourCaisse(monde, tx + dx, y)) {
        return { type: caisse.lourde ? 'tentative' : 'poussee', caisse };
    }
    // Règle 4 : une caisse lourde ne se grimpe jamais
    if (caisse && caisse.lourde && !caisse.fixee) return null;
    if (caisse || estBloc(monde, tx, y)) {
        if (libreDocker(monde, tx, y - 1) && libreDocker(monde, x, y - 1)) return { type: 'grimpe', x: tx, y: y - 1 };
        return null;
    }
    return { type: 'marche', x: tx, y: chuteDocker(monde, tx, y) };
}

/**
 * Pousse la caisse `id` d'une case dans le sens `dx` ; le docker `dockerId` (s'il est donné) prend sa place. Rend
 * le nouveau monde et le mouvement `{ caisse, de, a }` (position de départ, position finale après la chute).
 */
export function pousser(monde, id, dx, dockerId = null) {
    const suivant = copier(monde);
    const caisse = suivant.caisses.find(c => c.id === id);
    const de = { x: caisse.x, y: caisse.y };
    caisse.x += dx;
    const docker = suivant.dockers.find(d => d.id === dockerId);
    if (docker) {
        docker.x = de.x;
        docker.y = de.y;
    }
    const chutes = stabiliser(suivant);
    const fin = suivant.caisses.find(c => c.id === id);
    return { monde: suivant, mouvement: { caisse: id, de, a: { x: fin.x, y: fin.y } }, chutes };
}

/** Caisses non fixées qui reposent dans une zone, parmi `ids` : elles sont à juger (section 3). */
export function aJuger(monde, ids) {
    return monde.caisses.filter(c => ids.includes(c.id) && !c.fixee && estZone(monde, c.x, c.y)).map(c => c.id);
}

/**
 * Action d'un docker (`gauche`, `droite`, `haut`, `bas`) à l'heure `maintenant` (ms, serveur).
 * `lourdes` : tentatives en cours sur les caisses lourdes `[{ caisse, sens, docker, a }]` (règle 9).
 *
 * @returns {{ monde, evenement: ('marche'|'grimpe'|'echelle'|'poussee'|'tentative'|'rien'), mouvement: (Object|null),
 *   aJuger: number[], lourdes: Object[] }}
 */
export function agir(monde, dockerId, sens, { maintenant = 0, lourdes = [] } = {}) {
    const docker = monde.dockers.find(d => d.id === dockerId);
    const recentes = lourdes.filter(t => maintenant - t.a < DELAI_LOURDE && t.a <= maintenant);
    const rien = { monde, evenement: 'rien', mouvement: null, aJuger: [], lourdes: recentes };
    if (!docker) return rien;
    const p = pas(monde, docker.x, docker.y, sens);
    if (!p) return rien;
    if (p.type === 'poussee' || p.type === 'tentative') {
        const dx = DIRECTIONS[sens];
        if (p.type === 'tentative') {
            const partenaire = recentes.find(t => t.caisse === p.caisse.id && t.sens === sens && t.docker !== dockerId);
            if (!partenaire) {
                const autres = recentes.filter(t => !(t.caisse === p.caisse.id && t.docker === dockerId));
                return { ...rien, evenement: 'tentative', lourdes: [...autres, { caisse: p.caisse.id, sens, docker: dockerId, a: maintenant }] };
            }
        }
        const r = pousser(monde, p.caisse.id, dx, dockerId);
        const bouges = [r.mouvement.caisse, ...r.chutes.map(c => c.id)];
        return {
            monde: r.monde, evenement: 'poussee', mouvement: r.mouvement,
            aJuger: aJuger(r.monde, bouges),
            lourdes: recentes.filter(t => t.caisse !== p.caisse.id),
        };
    }
    const suivant = copier(monde);
    const moi = suivant.dockers.find(d => d.id === dockerId);
    moi.x = p.x;
    moi.y = p.y;
    stabiliser(suivant);
    return { ...rien, monde: suivant, evenement: p.type };
}

/** Clé d'un monde pour le solveur : positions des caisses (et fixées) ; les dockers à part. */
export function cleCaisses(monde) {
    return monde.caisses.map(c => `${c.x},${c.y}${c.fixee ? 'f' : ''}`).join(';');
}

/** Monde stabilisé (caisses et dockers posés), tel qu'au départ d'un entrepôt. */
export function poser(monde) {
    const suivant = copier(monde);
    stabiliser(suivant);
    return suivant;
}

/** Copie de travail (pour les modules du jeu). */
export { copier as copierMonde, stabiliser as stabiliserMonde };
