import { Controller } from '@hotwired/stimulus';
import { Chemin } from '../../portail/chemin/chemin.js';
import { largeurEtiquette, placerEtiquette } from '../../portail/chemin/etiquette.js';
import { avanceesDesHaltes, largeurHalte, placerTexteHalte, seRecouvrent } from '../../portail/chemin/halte.js';
import { repartirPresents } from '../../portail/chemin/visiteurs.js';
import { dessinerJeton } from '../../portail/jeton.js';
import { api, etapesDeLaPage, etatPresence, progressionDuJoueur } from '../../portail/navinum.js';
import { progressionExposition } from '../../portail/progression.js';

/*
 * Accueil du portail (#600) : le chemin des expositions. Le serveur rend une simple liste de liens ; ce contrôleur
 * dessine le chemin (assets/portail/chemin/) et pose chaque lien à côté de sa scène. Sans canvas, la liste reste.
 * Pour un joueur connecté : son avatar sur le chemin, progression de chaque exposition et bouton « Reprendre » de sa partie
 * en cours. Visiteurs présents (#400) autour des scènes : portail--presence les lit, ce contrôleur les montre.
 * Question à découvrir (#598) : un <details> rendu par le serveur, posé sur le chemin avant son exposition.
 */
/** Avancée possible après la dernière scène : elle laisse la place au pied de page. */
const SUITE = 0.95;
/** Avancée qui sépare le visiteur d'une scène dont le texte complet s'affiche. */
const DEVANT = 0.5;
/** Attente après le dernier mouvement avant de noter la place du visiteur (ms). */
const PAUSE = 200;

export default class extends Controller {
    static targets = ['toile', 'espace', 'scene', 'lien', 'texteProgression', 'reprendre', 'reprendreTitre', 'erreur', 'liste', 'question'];
    static classes = ['anime', 'simple'];

    connect() {
        this.element.classList.add(this.animeClass); // avant le moteur : il mesure la toile affichée
        this.tailles = this.sceneTargets.map(() => ({ largeur: 0, hauteur: 0 }));
        this.scenes = this.sceneTargets.map((el) => ({ ...JSON.parse(el.dataset.scene), progression: [] }));
        this.taillesQuestions = this.questionTargets.map(() => ({ largeur: 0, hauteur: 0 }));
        const avancees = avanceesDesHaltes(this.questionTargets.map((el) => Number(el.dataset.rang)));
        this.haltes = this.questionTargets.map((el, i) => ({ v: avancees[i], ouverte: this.details(el).open }));
        this.chemin = new Chemin(this.toileTarget, {
            scenes: this.scenes,
            suite: SUITE,
            espace: this.espaceTarget,
            auDessin: (etat) => this.placer(etat),
            auToucher: (rang) => this.toucher(rang),
            haltes: this.haltes,
            auToucherHalte: (rang) => { const d = this.details(this.questionTargets[rang]); d.open = !d.open; },
            depart: this.placeNotee(),
        });
        if (!this.chemin.ctx) {
            this.element.classList.replace(this.animeClass, this.simpleClass);
        } else {
            this.observateur = new ResizeObserver((entrees) => this.mesurer(entrees));
            [...this.sceneTargets, ...this.questionTargets].forEach((el) => this.observateur.observe(el));
            // La place est rendue par avancée, et non en px : elle reste bonne si le téléphone a été tourné entre-temps
            window.history.scrollRestoration = 'manual';
        }
        this.montrerPresents();
        this.afficherProgression();
    }

    disconnect() {
        this.observateur?.disconnect();
        clearTimeout(this.pause);
        window.history.scrollRestoration = 'auto';
        this.chemin.arreter();
    }

    /** Tailles des textes, relues seulement quand elles changent : les lire à chaque image ralentirait le dessin. */
    mesurer(entrees) {
        for (const { target } of entrees) {
            const question = this.questionTargets.indexOf(target);
            const taille = { largeur: target.offsetWidth, hauteur: target.offsetHeight };
            if (question >= 0) this.taillesQuestions[question] = taille;
            else this.tailles[this.sceneTargets.indexOf(target)] = taille;
        }
        this.chemin.demander();
    }

    /** Après chaque image du chemin : chaque texte suit sa scène. */
    placer({ plan, vue, avancee, etats }) {
        const nouveauPlan = plan !== this.plan;
        this.plan = plan;
        const poses = this.questionTargets.map((el, rang) => {
            const halte = plan.haltes[rang];
            const { ouverte } = this.haltes[rang];
            if (nouveauPlan || el.ouverte !== ouverte) {
                el.ouverte = ouverte;
                el.style.width = `${largeurHalte(vue, halte, ouverte)}px`;
                el.classList.toggle('portail-question--gauche', !vue.large && halte.x > 0.05);
            }
            const { x, y, opacite } = placerTexteHalte(vue, halte, this.taillesQuestions[rang], { avancee, ouverte });
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
            el.style.opacity = opacite.toFixed(2);
            el.classList.toggle('portail-question--cachee', opacite <= 0.3);
            return { x, y, opacite, ...this.taillesQuestions[rang] };
        });
        this.sceneTargets.forEach((el, rang) => {
            const scene = plan.scenes[rang];
            if (nouveauPlan) {
                el.style.width = `${largeurEtiquette(vue, scene)}px`;
                el.classList.toggle('portail-scene--gauche', scene.cote < 0);
            }
            const place = placerEtiquette(vue, scene, this.tailles[rang]);
            const { x, y } = place;
            // Une question posée par-dessus : le texte de l'exposition s'efface, au lieu de se mêler au sien
            const dessus = poses.filter((question) => seRecouvrent(question, { ...place, ...this.tailles[rang] })).map((q) => q.opacite);
            const opacite = place.opacite * (1 - Math.max(0, ...dessus));
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
            el.style.opacity = (opacite * (etats[rang].ouverture > 0 ? 1 : 0.7)).toFixed(2);
            el.classList.toggle('portail-scene--cachee', opacite <= 0.3);
            el.classList.toggle('portail-scene--devant', Math.abs(avancee - scene.v) < DEVANT);
        });
        this.element.classList.toggle('portail-accueil--parti', avancee > 0.1);
        if (avancee !== this.avancee) {
            this.avancee = avancee;
            clearTimeout(this.pause);
            this.pause = setTimeout(() => this.noterPlace(), PAUSE);
        }
    }

    /** Place notée à la visite précédente, si le visiteur y revient ; un lien vers l'accueil, lui, mène au départ. */
    placeNotee() {
        const [navigation] = performance.getEntriesByType('navigation');
        const place = window.history.state?.avancee;
        return ['back_forward', 'reload'].includes(navigation?.type) && Number.isFinite(place) ? place : null;
    }

    /** Garde la place du visiteur dans l'historique : le bouton Précédent et un rechargement y ramènent. */
    noterPlace() {
        window.history.replaceState({ ...window.history.state, avancee: this.avancee }, '');
    }

    /** Précédent sans changer de page (après « Revenir au départ »). */
    revenir({ state }) {
        if (Number.isFinite(state?.avancee)) this.chemin.allerA(state.avancee);
    }

    /** Scène touchée sur la toile : comme son lien, ou on s'en approche si elle est encore fermée. */
    toucher(rang) {
        if (this.chemin.etats[rang].ouverture > 0) this.lienTargets[rang].click();
        else this.chemin.allerA(rang);
    }

    /** Lien survolé ou choisi au clavier : sa scène est mise en valeur ; au clavier, on va devant elle. */
    designer(event) {
        const rang = this.sceneTargets.indexOf(event.currentTarget);
        this.chemin.designer(rang);
        if (event.type === 'focusin' && event.target.matches(':focus-visible')) this.chemin.allerA(rang);
    }

    details(question) {
        return question.querySelector('details');
    }

    /** Question ouverte ou refermée : son texte change de taille, sa halte s'éclaire. */
    basculerQuestion({ currentTarget }) {
        const rang = this.questionTargets.findIndex((el) => el.contains(currentTarget));
        this.haltes[rang].ouverte = currentTarget.open;
        this.chemin.demander();
    }

    /** Question choisie au clavier : on va devant elle. */
    approcherQuestion({ currentTarget, target }) {
        if (target.matches(':focus-visible')) this.chemin.allerA(this.haltes[this.questionTargets.indexOf(currentTarget)].v);
    }

    /**
     * Visiteurs présents autour de chaque scène : un pion pour ceux qui se montrent (lus pour un compte seulement), une
     * lumière anonyme pour les autres. Le nombre est écrit dans la page.
     */
    montrerPresents() {
        const { nombres, visibles } = etatPresence();
        this.sceneTargets.forEach((el, rang) => {
            const id = el.dataset.exposition;
            const nombre = nombres?.disponible ? nombres.expositions?.[id] ?? 0 : 0;
            const ici = nombre ? (visibles?.joueurs ?? []).filter((joueur) => joueur.expositions.includes(id)) : [];
            const { visibles: montres, autres } = repartirPresents(nombre, ici);
            this.scenes[rang].presents = { autres, visibles: montres.map((joueur) => this.pion(joueur)) };
        });
        this.chemin.demander();
    }

    /** Pion d'un visiteur ; son avatar n'est dessiné qu'une fois. */
    pion(joueur) {
        this.pions ??= new Map();
        const cle = JSON.stringify([joueur.pseudo, joueur.avatar, joueur.avatarReglages]);
        if (!this.pions.has(cle)) {
            const pion = { nom: joueur.pseudo, jeton: null };
            this.pions.set(cle, pion);
            dessinerJeton(joueur).then((jeton) => {
                pion.jeton = jeton;
                this.chemin.demander();
            });
        }
        return this.pions.get(cle);
    }

    oublier() {
        this.chemin.designer(-1);
    }

    async afficherProgression() {
        const progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        if (!progression) return;
        dessinerJeton(api.auth.joueur()).then((jeton) => {
            this.chemin.joueur = jeton;
            this.chemin.demander();
        });
        this.sceneTargets.forEach((el, rang) => {
            const { etats, texte, reprendre } = progressionExposition(JSON.parse(el.dataset.etapes), progression);
            this.scenes[rang].progression = etats;
            this.texteProgressionTargets.filter((t) => t.dataset.exposition === el.dataset.exposition).forEach((t) => { t.textContent = texte; });
            const etape = reprendre && etapesDeLaPage()[reprendre];
            if (!etape?.lancable) return;
            this.reprendreTitreTargets[rang].textContent = etape.titre;
            this.reprendreTargets[rang].dataset.etape = reprendre;
            this.reprendreTargets[rang].hidden = false;
            el.classList.add('portail-scene--en-cours');
        });
        this.chemin.demander();
    }

    /** Reprend la partie en cours. */
    async reprendre({ currentTarget: bouton }) {
        if (bouton.getAttribute('aria-busy') === 'true') return;
        bouton.setAttribute('aria-busy', 'true');
        this.erreurTarget.hidden = true;
        try {
            window.location.assign(await api.portail.lancer(bouton.dataset.etape));
        } catch (error) {
            const { titre, message } = window.NavinumAPI.erreurs.decrire(error);
            this.erreurTarget.textContent = `${titre} : ${message}`;
            this.erreurTarget.hidden = false;
        }
        bouton.removeAttribute('aria-busy');
    }

    ouvrirListe() {
        this.listeTarget.showModal();
    }

    fermerListe() {
        this.listeTarget.close();
    }

    /** Clic sur le fond, hors de la fenêtre. */
    clicFond(event) {
        if (event.target === this.listeTarget) this.fermerListe();
    }
}
