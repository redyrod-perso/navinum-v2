import { cadrer } from '../../portail/chemin/camera.js';
import { carrefourPossible, tracerCarrefour } from '../../portail/chemin/carrefour.js';
import { largeurNom, placerNom } from '../../portail/chemin/etiquette.js';
import { etapesDeLaPage } from '../../portail/navinum.js';
import { PageChemin } from '../../portail/page_chemin.js';
import { etatJeu, progressionExposition, texteJeu } from '../../portail/progression.js';

/*
 * Page d'une exposition (#601) : un carrefour d'où part une ligne de couleur par parcours, dessiné par PageChemin
 * (assets/portail/page_chemin.js) à partir de la liste rendue par le serveur. Première scène : l'exposition ; puis les jeux,
 * parcours par parcours. Un jeu touché ouvre sa présentation (portail--presentation, sur le même élément) ; `data-ouverte`
 * désigne celui qui est présenté, et le visiteur est alors devant lui.
 * Fenêtre minuscule : la page reste la liste, et change si la fenêtre change.
 */
/** Avancée possible après la dernière arrivée : elle laisse la place au pied de page. */
const SUITE = 0.3;

export default class extends PageChemin {
    static targets = ['ligne', 'nom', 'etat', 'action'];

    connect() {
        this.scenes = this.lireScenes();
        this.scenes[0].inerte = true; // on y est déjà : rien à ouvrir
        this.parcours = this.ligneTargets.map((ligne) => ({
            jeux: this.sceneTargets.filter((el) => ligne.contains(el)).length,
            nomme: this.nomTargets.some((el) => ligne.contains(el)),
        }));
        this.largeur = null;
        this.ecouteur = new AbortController();
        window.addEventListener('resize', () => this.adapter(), { signal: this.ecouteur.signal });
        this.adapter();
        this.afficherProgression();
    }

    disconnect() {
        this.ecouteur.abort();
        super.disconnect();
    }

    get textes() {
        return [...this.sceneTargets, ...this.nomTargets];
    }

    /** Dessine le carrefour si l'écran en a la place ; sinon, montre la liste. */
    adapter() {
        // Hauteur seule : la barre d'adresse d'un téléphone, qui va et vient ; la page ne change pas de forme pour elle
        if (window.innerWidth === this.largeur) return;
        this.largeur = window.innerWidth;
        const possible = carrefourPossible(cadrer(window.innerWidth, window.innerHeight));
        if (possible && !this.chemin) {
            this.demarrer({
                tracer: (nombre, cadre, options) => tracerCarrefour(this.parcours, cadre, options),
                suite: SUITE,
                depart: this.avancee ?? this.placeNotee(),
            });
            if (!this.chemin) return;
            this.chemin.ligneDuJoueur = this.ligneDuJoueur ?? 0;
            this.allerAuJeuPresente();
        } else if (!possible) {
            this.arreter();
            this.rendreLaListe();
        }
    }

    /** Page ouverte par l'adresse d'un jeu, ou redessinée sous sa présentation. */
    allerAuJeuPresente() {
        const rang = this.rangDuJeu(this.element.dataset.ouverte);
        if (rang < 0) return;
        this.chemin.allerA(this.plan.scenes[rang].v, { doux: false });
        this.chemin.couvrir(true);
    }

    rangDuJeu(id) {
        return id ? this.sceneTargets.findIndex((el) => el.dataset.etape === id) : -1;
    }

    /** Anneau de la scène d'un jeu à l'écran ; null si elle n'est pas dessinée. */
    cercleDe(id) {
        return this.cercle(this.rangDuJeu(id));
    }

    placerAutres({ plan, vue }, nouveauPlan) {
        const noms = plan.lignes.map((ligne) => ligne.nom).filter(Boolean);
        this.nomTargets.forEach((el, rang) => {
            if (nouveauPlan) {
                el.style.maxWidth = `${largeurNom(vue, noms[rang])}px`;
                el.classList.toggle('portail-voie--sur', noms[rang].sur);
            }
            const place = placerNom(vue, noms[rang], this.taille(el));
            this.poser(el, place, place.opacite, 'portail-voie--cachee');
        });
        return [];
    }

    /** Nom d'un parcours touché : on va à son premier jeu. Sans le dessin, son lien y mène de lui-même. */
    allerAuParcours(event) {
        if (!this.chemin) return;
        event.preventDefault();
        const ligne = this.ligneTargets.findIndex((el) => el.contains(event.currentTarget));
        this.chemin.allerAScene(this.plan.lignes[ligne].rangs[0]);
    }

    /** Nom choisi au clavier : on va devant lui. */
    approcherNom({ currentTarget, target }) {
        if (!this.chemin || !target.matches(':focus-visible')) return;
        const ligne = this.ligneTargets.findIndex((el) => el.contains(currentTarget));
        this.chemin.allerA(this.plan.lignes[ligne].nom.v);
    }

    /** Jeu choisi : on va devant lui, sa présentation s'ouvre au même moment (portail--presentation). */
    approcher({ currentTarget }) {
        if (!this.chemin) return;
        const rang = this.sceneTargets.findIndex((el) => el.contains(currentTarget));
        this.chemin.allerAScene(rang);
        clearTimeout(this.pause);
        this.noterPlace(this.plan.scenes[rang].v); // à la fermeture, Précédent ramène devant ce jeu
    }

    /** Jeu choisi dans la « Liste » : la même présentation, au même endroit. */
    choisirDansLaListe(event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        this.fermerListe();
        const lien = document.getElementById(event.currentTarget.dataset.jeu);
        if (!this.chemin) lien.scrollIntoView({ block: 'center' });
        this.ouvrirScene(this.sceneTargets.indexOf(lien));
    }

    async afficherProgression() {
        const progression = await this.lireProgression();
        const index = etapesDeLaPage();
        this.sceneTargets.forEach((el, rang) => {
            const id = el.dataset.etape;
            if (!id) return;
            const etat = etatJeu(id, index[id], progression);
            const { texte, action } = texteJeu(etat);
            const [champ, bouton] = [this.etatTargets, this.actionTargets].map((cibles) => cibles.find((cible) => el.contains(cible)));
            champ.textContent = texte;
            champ.hidden = !texte;
            bouton.textContent = action;
            el.classList.toggle('portail-scene--reprendre', etat === 'en_cours');
            this.scenes[rang].progression = [etat];
        });
        if (!progression) return;
        this.texteProgressionTargets.forEach((el) => {
            el.textContent = progressionExposition(JSON.parse(el.dataset.etapes), progression).texte;
        });
        this.reprendreDepuisLeDepart(progression, index);
        this.chemin?.demander();
    }

    /** Partie en cours dans cette exposition : proposée dès l'arrivée, et l'avatar avance sur la ligne de ce jeu. */
    reprendreDepuisLeDepart({ reprendre }, index) {
        const rang = this.rangDuJeu(reprendre?.etape);
        if (rang < 0 || !index[reprendre.etape]?.lancable) return;
        this.proposerDeReprendre(this.reprendreTarget, reprendre.etape, index[reprendre.etape]);
        this.ligneDuJoueur = this.ligneTargets.findIndex((el) => el.contains(this.sceneTargets[rang]));
        if (this.chemin) this.chemin.ligneDuJoueur = this.ligneDuJoueur;
    }
}
