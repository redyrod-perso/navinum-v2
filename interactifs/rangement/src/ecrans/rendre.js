/** Choix de l'écran (#347, #360) : selon l'état partagé et l'heure, préparation, annonce ou pause, jeu, fin. */
import { el } from '../affichage/dom.js';
import { entrepotRegle } from '../logique/equipe.js';
import { finParLeServeur } from '../logique/epreuve.js';
import { ctx, epreuve, etat, finiParLeServeur, maintenant, noms, textes, trouvesParLeServeur } from '../etat.js';
import { afficher, fermerVue, majAttente, majFiches, majScore } from './commun.js';
import { ecranFin } from './fin.js';
import { construireJeu, majJeu } from './jeu.js';
import { ecranAttente, ecranPause } from './pause.js';

/** Écran selon l'état partagé et l'heure : préparation, annonce de l'entrepôt (et bilan du précédent), jeu, fin. */
export function rendre() {
    if (!etat.equipe) return;
    const p = finiParLeServeur() && etat.partage
        ? finParLeServeur(etat.partage, ctx(), { trouves: trouvesParLeServeur(), fin: epreuve().fin })
        : etat.partage;
    if (!p) {
        if (etat.ecran !== 'preparation') {
            etat.ecran = 'preparation';
            fermerVue();
            afficher(el('p', { class: 'nv-doux', role: 'status' }, `Préparation de l'${textes().entrepot}…`));
        }
        return;
    }
    majScore(p.score);
    if (p.fin) {
        if (etat.ecran !== 'fin') ecranFin(p);
        majFiches();
        return;
    }
    if (maintenant() < p.debut) {
        // Plateau réglé (#360) gardé à l'écran avec le bilan ; sinon (premier entrepôt) l'annonce
        const regle = entrepotRegle(p, ctx());
        const cle = `${regle ? 'pause' : 'attente'}-${p.entrepot}`;
        if (etat.ecran !== cle) (regle ? ecranPause(p, regle) : ecranAttente(p));
        else majAttente(p);
        majFiches();
        // Ouverture à l'heure dite, sans attendre le battement suivant
        clearTimeout(etat.minuteurOuverture);
        etat.minuteurOuverture = setTimeout(rendre, Math.max(0, p.debut - maintenant()) + 20);
        return;
    }
    const cle = `jeu-${p.entrepot}-${noms().join(',')}`;
    if (etat.ecran !== cle) {
        etat.ecran = cle;
        construireJeu(p);
    }
    majJeu();
}
