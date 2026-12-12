/*
 * Niveaux (logique pure) : réglages de la configuration (admin) bornés et complétés, pour que le moteur ne reçoive
 * jamais de valeur absurde.
 */
import { normaliserQuiz } from './quiz.js';

const borne = (v, min, max, defaut) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};

/**
 * @param {Object} brut - un élément de `niveaux` de la configuration
 * @param {number} rang - 0 pour le premier niveau
 */
export function normaliserNiveau(brut = {}, rang = 0) {
    const n = brut && typeof brut === 'object' ? brut : {};
    const rodeurs = Math.round(borne(n.rodeurs, 1, 8, 1));
    const gardiens = Math.round(borne(n.gardiens, 0, 6, 0));
    return {
        image: typeof n.image === 'string' ? n.image : '',
        titre: typeof n.titre === 'string' && n.titre.trim() ? n.titre.trim() : `Niveau ${rang + 1}`,
        legende: typeof n.legende === 'string' ? n.legende : '',
        anecdote: typeof n.anecdote === 'string' ? n.anecdote : '',
        credit: typeof n.credit === 'string' ? n.credit : '',
        texteAlternatif: typeof n.texteAlternatif === 'string' ? n.texteAlternatif : '',
        objectif: Math.round(borne(n.objectif, 10, 99, 75)),
        rodeurs,
        gardiens,
        // À plusieurs (#333) : ennemis moins nombreux, la moitié (arrondie au-dessus) par défaut
        rodeursAPlusieurs: Math.round(borne(n.rodeursAPlusieurs, 1, 8, Math.ceil(rodeurs / 2))),
        gardiensAPlusieurs: Math.round(borne(n.gardiensAPlusieurs, 0, 6, Math.ceil(gardiens / 2))),
        traqueur: n.traqueur === true,
        vitesse: borne(n.vitesse, 0.3, 3, 1),
        vitesseGardiens: borne(n.vitesseGardiens, 0.3, 3, 1),
        bonus: n.bonus !== false,
        pieges: n.pieges === true,
        partPieges: Math.round(borne(n.partPieges, 0, 100, 35)),
        duree: Math.round(borne(n.duree, 0, 1800, 0)),
        quiz: normaliserQuiz(n.quiz),
    };
}

/** Liste des niveaux de la configuration (au moins un). */
export function normaliserNiveaux(liste) {
    const niveaux = Array.isArray(liste) ? liste : [];
    return (niveaux.length ? niveaux : [{}]).map((n, i) => normaliserNiveau(n, i));
}

/**
 * Image d'un niveau : adresse donnée par Navinum, une image de la médiathèque ou une image livrée avec le jeu (#183,
 * adresse absolue dans le dossier du jeu) ; un chemin relatif (`images/x.jpg`) se charge aussi tel quel.
 */
export function imageDuNiveau(niveau) {
    return niveau.image || '';
}

/**
 * Niveau de départ d'une partie créée (#426) : celui à reprendre (mémoire du joueur, s'il existe encore), sinon le
 * premier ; `recommencer` (« Recommencer au niveau 1 ») force le premier. Rang à partir de 1.
 */
export function niveauDeDepart(niveauMemorise, total, recommencer = false) {
    const n = Math.round(Number(niveauMemorise));
    return !recommencer && n > 1 && n <= total ? n : 1;
}
