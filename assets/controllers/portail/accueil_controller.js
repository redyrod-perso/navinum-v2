import { avanceesDesHaltes, largeurHalte, placerTexteHalte } from '../../portail/chemin/halte.js';
import { api, EN_APERCU, etapesDeLaPage } from '../../portail/navinum.js';
import { PageChemin } from '../../portail/page_chemin.js';
import { ordreDesExpositions, progressionExposition, suiteDeLAccueil } from '../../portail/progression.js';

/*
 * Accueil du portail (#600) : le chemin des expositions, dessiné par PageChemin (assets/portail/page_chemin.js) à partir
 * de la liste de liens rendue par le serveur. Ici, ce qui est propre à l'accueil : progression de chaque exposition et
 * bouton « Reprendre » de la partie en cours ; question à découvrir (#598), un <details> rendu par le serveur, posé sur
 * le chemin avant son exposition.
 *
 * L'exposition où le joueur a une partie à reprendre passe en premier. Elle est rangée avant le premier dessin, quand la
 * page ne montre encore que son fond (la liste du serveur est cachée, voir `portail-secours` dans portail.css) : rien ne
 * se déplace sous les yeux du visiteur.
 */
/** Avancée possible après la dernière scène : elle laisse la place au pied de page. */
const SUITE = 0.95;
/** Attente au plus de la progression avant de dessiner (ms), moins que les 4 s de `portail-secours` ; en retard : ordre du serveur. */
const ATTENTE = 1500;

export default class extends PageChemin {
    static targets = ['question'];

    async connect() {
        this.haltes = [];
        const place = await this.rangerExpositions();
        if (!this.element.isConnected) return;
        this.scenes = this.lireScenes();
        const avancees = avanceesDesHaltes(this.questionTargets.map((el) => Number(el.dataset.rang)));
        this.haltes = this.questionTargets.map((el, i) => ({ v: avancees[i], ouverte: this.details(el).open }));
        this.demarrer({
            suite: SUITE,
            haltes: this.haltes,
            ...place,
            auToucherHalte: (rang) => { const d = this.details(this.questionTargets[rang]); d.open = !d.open; },
        });
        if (EN_APERCU && this.chemin) this.seMettreDevant(document.body.dataset);
        this.afficherProgression();
        this.suivreParties();
    }

    /** Aperçu de l'admin (#820) : devant l'exposition qu'on règle, ou devant sa question, ouverte. */
    seMettreDevant({ apercuDevant: exposition, apercuQuestion }) {
        const question = apercuQuestion === undefined ? -1 : this.questionTargets.findIndex((el) => el.dataset.question === exposition);
        const rang = this.sceneTargets.findIndex((el) => el.dataset.exposition === exposition);
        if (question >= 0) {
            this.chemin.allerA(this.haltes[question].v, { doux: false });
            const details = this.details(this.questionTargets[question]);
            details.dataset.apercuOuverte = '';
            details.open = true;
        } else if (rang > 0) this.chemin.allerA(this.plan.scenes[rang].v, { doux: false });
    }

    /**
     * Met en premier l'exposition de la partie à reprendre, dans la liste de la page (que suit le clavier) et dans « Liste ».
     * @returns {Promise<{depart?: null}>} options du chemin : la place notée ne vaut plus si une autre exposition est
     *   passée en premier depuis, le visiteur est alors au départ, devant elle
     */
    async rangerExpositions() {
        const scenes = [...this.sceneTargets];
        if (scenes.length > 1 && api.auth.joueur()) {
            const progression = await Promise.race([this.lireProgression(), new Promise((fin) => { setTimeout(fin, ATTENTE, null); })]);
            const enCours = progression?.reprendre?.etape;
            const ordre = ordreDesExpositions(scenes.map((el) => JSON.parse(el.dataset.etapes)), etapesDeLaPage()[enCours]?.lancable ? enCours : null);
            if (ordre[0] !== 0) this.ranger(ordre, scenes);
        }
        const premiere = this.sceneTargets[0].dataset.exposition;
        const { premiere: avant = premiere } = window.history.state ?? {};
        window.history.replaceState({ ...window.history.state, premiere }, '');
        return avant === premiere ? {} : { depart: null };
    }

    ranger(ordre, scenes) {
        const parRang = new Map(this.questionTargets.map((el) => [Number(el.dataset.rang), el]));
        parRang.forEach((el, origine) => { el.dataset.rang = ordre.indexOf(origine); });
        scenes[0].parentElement.append(...suiteDeLAccueil(ordre, scenes, parRang));
        const liste = this.listeTarget.querySelector('ul');
        const lignes = [...liste.children];
        liste.append(...ordre.map((origine) => lignes[origine]));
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
        if (!this.haltes[rang]) return; // chemin pas encore dessiné : il lira l'état de la question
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
