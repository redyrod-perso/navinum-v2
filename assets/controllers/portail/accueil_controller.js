import { Controller } from '@hotwired/stimulus';
import { Chemin } from '../../portail/chemin/chemin.js';
import { largeurEtiquette, placerEtiquette } from '../../portail/chemin/etiquette.js';
import { api, etapesDeLaPage, progressionDuJoueur } from '../../portail/navinum.js';
import { progressionExposition } from '../../portail/progression.js';

/*
 * Accueil du portail (#600) : le chemin des expositions. Le serveur rend une simple liste de liens ; ce contrôleur
 * dessine le chemin (assets/portail/chemin/) et pose chaque lien à côté de sa scène. Sans canvas, la liste reste.
 * Pour un joueur connecté : progression de chaque exposition et bouton « Reprendre » de sa partie en cours.
 */
/** Avancée possible après la dernière scène : elle laisse la place au pied de page. */
const SUITE = 0.95;
/** Avancée qui sépare le visiteur d'une scène dont le texte complet s'affiche. */
const DEVANT = 0.5;

export default class extends Controller {
    static targets = ['toile', 'espace', 'scene', 'lien', 'texteProgression', 'reprendre', 'reprendreTitre', 'erreur', 'liste'];
    static classes = ['anime', 'simple'];

    connect() {
        this.element.classList.add(this.animeClass); // avant le moteur : il mesure la toile affichée
        this.tailles = this.sceneTargets.map(() => ({ largeur: 0, hauteur: 0 }));
        this.scenes = this.sceneTargets.map((el) => ({ ...JSON.parse(el.dataset.scene), progression: [] }));
        this.chemin = new Chemin(this.toileTarget, {
            scenes: this.scenes,
            suite: SUITE,
            espace: this.espaceTarget,
            auDessin: (etat) => this.placer(etat),
            auToucher: (rang) => this.toucher(rang),
        });
        if (!this.chemin.ctx) {
            this.element.classList.replace(this.animeClass, this.simpleClass);
        } else {
            this.observateur = new ResizeObserver((entrees) => this.mesurer(entrees));
            this.sceneTargets.forEach((el) => this.observateur.observe(el));
        }
        this.afficherProgression();
    }

    disconnect() {
        this.observateur?.disconnect();
        this.chemin.arreter();
    }

    /** Tailles des textes, relues seulement quand elles changent : les lire à chaque image ralentirait le dessin. */
    mesurer(entrees) {
        for (const { target } of entrees) {
            this.tailles[this.sceneTargets.indexOf(target)] = { largeur: target.offsetWidth, hauteur: target.offsetHeight };
        }
        this.chemin.demander();
    }

    /** Après chaque image du chemin : chaque texte suit sa scène. */
    placer({ plan, vue, avancee, etats }) {
        const nouveauPlan = plan !== this.plan;
        this.plan = plan;
        this.sceneTargets.forEach((el, rang) => {
            const scene = plan.scenes[rang];
            if (nouveauPlan) {
                el.style.width = `${largeurEtiquette(vue, scene)}px`;
                el.classList.toggle('portail-scene--gauche', scene.cote < 0);
            }
            const { x, y, opacite } = placerEtiquette(vue, scene, this.tailles[rang]);
            el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
            el.style.opacity = (opacite * (etats[rang].ouverture > 0 ? 1 : 0.7)).toFixed(2);
            el.classList.toggle('portail-scene--cachee', opacite <= 0.3);
            el.classList.toggle('portail-scene--devant', Math.abs(avancee - scene.v) < DEVANT);
        });
        this.element.classList.toggle('portail-accueil--parti', avancee > 0.1);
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

    oublier() {
        this.chemin.designer(-1);
    }

    async afficherProgression() {
        const progression = api.auth.joueur() ? await progressionDuJoueur() : null;
        if (!progression) return;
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
