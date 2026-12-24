import { avanceesDesHaltes, largeurHalte, placerTexteHalte } from '../../portail/chemin/halte.js';
import { etapesDeLaPage } from '../../portail/navinum.js';
import { PageChemin } from '../../portail/page_chemin.js';
import { progressionExposition } from '../../portail/progression.js';

/*
 * Accueil du portail (#600) : le chemin des expositions, dessiné par PageChemin (assets/portail/page_chemin.js) à partir
 * de la liste de liens rendue par le serveur. Ici, ce qui est propre à l'accueil : progression de chaque exposition et
 * bouton « Reprendre » de la partie en cours ; question à découvrir (#598), un <details> rendu par le serveur, posé sur
 * le chemin avant son exposition.
 */
/** Avancée possible après la dernière scène : elle laisse la place au pied de page. */
const SUITE = 0.95;

export default class extends PageChemin {
    static targets = ['question'];

    connect() {
        this.scenes = this.lireScenes();
        const avancees = avanceesDesHaltes(this.questionTargets.map((el) => Number(el.dataset.rang)));
        this.haltes = this.questionTargets.map((el, i) => ({ v: avancees[i], ouverte: this.details(el).open }));
        this.demarrer({
            suite: SUITE,
            haltes: this.haltes,
            auToucherHalte: (rang) => { const d = this.details(this.questionTargets[rang]); d.open = !d.open; },
        });
        this.afficherProgression();
    }

    get textes() {
        return [...this.sceneTargets, ...this.questionTargets];
    }

    /** Une question passe par-dessus le texte d'une exposition. */
    placerAutres({ plan, vue, avancee }, nouveauPlan) {
        return this.questionTargets.map((el, rang) => {
            const halte = plan.haltes[rang];
            const { ouverte } = this.haltes[rang];
            if (nouveauPlan || el.ouverte !== ouverte) {
                el.ouverte = ouverte;
                el.style.width = `${largeurHalte(vue, halte, ouverte)}px`;
                el.classList.toggle('portail-question--gauche', !vue.large && halte.x > 0.05);
            }
            const place = placerTexteHalte(vue, halte, this.taille(el), { avancee, ouverte });
            this.poser(el, place, place.opacite, 'portail-question--cachee');
            return { ...place, ...this.taille(el) };
        });
    }

    details(question) {
        return question.querySelector('details');
    }

    /** Question ouverte ou refermée : son texte change de taille, sa halte s'éclaire. */
    basculerQuestion({ currentTarget }) {
        const rang = this.questionTargets.findIndex((el) => el.contains(currentTarget));
        this.haltes[rang].ouverte = currentTarget.open;
        this.chemin?.demander();
    }

    /** Question choisie au clavier : on va devant elle. */
    approcherQuestion({ currentTarget, target }) {
        if (target.matches(':focus-visible')) this.chemin?.allerA(this.haltes[this.questionTargets.indexOf(currentTarget)].v);
    }

    async afficherProgression() {
        const progression = await this.lireProgression();
        if (!progression) return;
        this.sceneTargets.forEach((el, rang) => {
            const { etats, texte, reprendre } = progressionExposition(JSON.parse(el.dataset.etapes), progression);
            this.scenes[rang].progression = etats;
            this.texteProgressionTargets.filter((t) => t.dataset.exposition === el.dataset.exposition).forEach((t) => { t.textContent = texte; });
            const etape = reprendre && etapesDeLaPage()[reprendre];
            if (!etape?.lancable) return;
            this.proposerDeReprendre(this.reprendreTargets[rang], reprendre, etape);
            el.classList.add('portail-scene--en-cours');
        });
        this.chemin?.demander();
    }
}
