import { cadrer } from '../../portail/chemin/camera.js';
import { carrefourPossible, tracerCarrefour } from '../../portail/chemin/carrefour.js';
import { largeurNom, placerNom } from '../../portail/chemin/etiquette.js';
import { api, EN_APERCU, etapesDeLaPage, reglages } from '../../portail/navinum.js';
import { PageChemin } from '../../portail/page_chemin.js';
import { nombreParties, partiesAttendent, partiesDe, placesPartie, proposerParties } from '../../portail/parties.js';
import { estInterrompu, etatJeu, jeuAttendu, progressionExposition, texteGains, texteJeu } from '../../portail/progression.js';
import { partieDeRetour } from '../../portail/retour.js';

/*
 * Page d'une exposition (#601) : un carrefour d'où part une ligne de couleur par parcours, dessiné par PageChemin
 * (assets/portail/page_chemin.js) à partir de la liste rendue par le serveur. Première scène : l'exposition ; puis les jeux,
 * parcours par parcours. Un jeu touché ouvre sa présentation (portail--presentation, sur le même élément) ; `data-ouverte`
 * désigne celui qui est présenté, et le visiteur est alors devant lui.
 * Au retour d'une partie (#602), il est devant ce jeu aussi, et la scène montre ce qu'elle a rapporté.
 * Fenêtre minuscule : la page reste la liste, et change si la fenêtre change.
 */
/** Avancée possible après la dernière arrivée : elle laisse la place au pied de page. */
const SUITE = 0.3;
/** Avancée au-delà de laquelle le visiteur a quitté la scène où ses gains sont montrés. */
const PARTI = 0.8;

export default class extends PageChemin {
    static targets = ['ligne', 'nom', 'etat', 'action', 'gains', 'annonce', 'partiesJeu', 'partiesJeuListe', 'partiesJeuNombre', 'erreurJeu'];
    static values = { id: String }; // et ceux de PageChemin

    connect() {
        this.scenes = this.lireScenes();
        this.scenes[0].inerte = true; // on y est déjà : rien à ouvrir
        this.parcours = this.ligneTargets.map((ligne) => ({
            jeux: this.sceneTargets.filter((el) => ligne.contains(el)).length,
            nomme: this.nomTargets.some((el) => ligne.contains(el)),
        }));
        this.largeur = null;
        this.gagne = null;
        this.retour = EN_APERCU ? null : partieDeRetour();
        if (this.retour) this.ligneDuJoueur = this.ligneDe(this.rangDuJeu(this.retour.etape));
        this.ecouteur = new AbortController();
        window.addEventListener('resize', () => this.adapter(), { signal: this.ecouteur.signal });
        this.adapter();
        if (this.retour && !this.chemin) this.sceneTargets[this.rangDuJeu(this.retour.etape)].scrollIntoView({ block: 'center' });
        this.afficherProgression();
        this.suivreParties({ exposition: this.idValue });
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
            const arrivee = this.avancee === undefined;
            this.demarrer({
                tracer: (nombre, cadre, options) => tracerCarrefour(this.parcours, cadre, options),
                suite: SUITE,
                depart: this.avancee ?? this.placeNotee(),
            });
            if (!this.chemin) return;
            this.chemin.ligneDuJoueur = this.ligneDuJoueur ?? 0;
            this.allerDevantLeJeu(arrivee);
            if (this.gagne) this.chemin.recompenser(this.gagne.rang, this.gagne.images);
        } else if (!possible) {
            this.arreter();
            this.rendreLaListe();
        }
    }

    /**
     * Page ouverte par l'adresse d'un jeu, ou redessinée sous sa présentation. À l'arrivée, aussi le jeu dont on revient, ou
     * celui de l'ancre (`#jeu-<étape>`, où mène l'adresse d'un parcours) si le visiteur ne retrouve pas déjà sa place.
     */
    allerDevantLeJeu(arrivee) {
        const { ouverte } = this.element.dataset;
        const ancre = this.placeNotee() === null ? window.location.hash.replace(/^#jeu-/, '') : null;
        const rang = this.rangDuJeu(ouverte ?? (arrivee ? this.retour?.etape ?? ancre : null));
        if (rang < 0) return;
        this.chemin.allerA(this.plan.scenes[rang].v, { doux: false });
        this.chemin.couvrir(Boolean(ouverte)); // même découverte, elle est dessinée tout de suite à cette place
    }

    placer(etat) {
        super.placer(etat);
        // Le défilement voulu, et non la caméra, qui le rattrape encore quand on arrive
        if (this.gagne && this.chemin && Math.abs(this.chemin.cible - etat.plan.scenes[this.gagne.rang].v) > PARTI) this.rangerGains();
    }

    /**
     * Gains de la partie dont on revient : la médaille tombe dans l'anneau du jeu, et son texte les nomme, à la place du jeu.
     * Sans médaille, les XP seulement, au-dessus du jeu. Le visiteur parti plus loin, la scène redevient comme les autres.
     */
    montrerGains(gains) {
        const textes = texteGains(gains);
        const rang = this.rangDuJeu(this.retour?.etape);
        if (!textes || rang < 0) return;
        const scene = this.sceneTargets[rang];
        const medaille = gains.medailles.length > 0;
        for (const el of this.gainsTarget.querySelectorAll('[data-gain]')) {
            el.textContent = textes[el.dataset.gain];
            el.hidden = !el.textContent;
        }
        this.gainsTarget.querySelector('a').hidden = !medaille;
        this.gainsTarget.hidden = false;
        scene.prepend(this.gainsTarget);
        scene.querySelector('.portail-scene-lien').hidden = medaille;
        this.annonceTarget.textContent = textes.annonce;
        this.gagne = { rang, images: gains.medailles.map(({ image }) => image) };
        this.chemin?.recompenser(rang, this.gagne.images);
    }

    rangerGains() {
        const { rang } = this.gagne;
        this.gagne = null;
        this.gainsTarget.hidden = true;
        this.sceneTargets[rang].querySelector('.portail-scene-lien').hidden = false;
        this.chemin.recompenser(-1);
    }

    /** Va devant un jeu, sans l'ouvrir (aperçu de l'admin, #819). */
    montrerJeu(id) {
        const rang = this.rangDuJeu(id);
        if (rang < 0) return;
        if (this.chemin) this.chemin.allerAScene(rang);
        else this.sceneTargets[rang].scrollIntoView({ block: 'center' });
    }

    rangDuJeu(id) {
        return id ? this.sceneTargets.findIndex((el) => el.dataset.etape === id) : -1;
    }

    /** Rang de la ligne (parcours) d'une scène. */
    ligneDe(rang) {
        return this.ligneTargets.findIndex((el) => el.contains(this.sceneTargets[rang]));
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
            const { texte, action } = texteJeu(etat, jeuAttendu(index[id], progression), estInterrompu(id, progression));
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
        this.montrerGains(progression.gains);
        this.chemin?.demander();
    }

    montrerParties(liste) {
        super.montrerParties(liste);
        this.montrerPartiesDuJeu();
    }

    /**
     * Parties ouvertes du jeu présenté (#500), dans sa présentation, qui la demande aussi à son ouverture. Ouverte par le lien
     * d'une partie, elle ne propose que celle-ci (#499).
     */
    montrerPartiesDuJeu() {
        const { ouverte: etape } = this.element.dataset;
        const index = etapesDeLaPage();
        const seule = Boolean(api.multijoueur.idPartieOuverte());
        const parties = this.parties && etape && !seule ? partiesDe(this.parties.flat(), 'etape', etape, index) : [];
        const nombre = this.parties && etape && !seule ? nombreParties(this.partiesParEtape, [etape], index) : 0;
        this.partiesJeuTarget.hidden = !nombre;
        const rejoindre = (partie, bouton) => this.lancer(bouton, partie.etape, { ouverte: partie.id }, this.erreurJeuTarget);
        this.listerParties(this.partiesJeuListeTarget, parties, rejoindre, (partie) => placesPartie(partie));
        this.ecrireNombre(this.partiesJeuNombreTarget, parties.length ? 0 : nombre, proposerParties(nombre), { ouvrable: reglages.mode !== 'sur_place', simple: partiesAttendent(nombre) });
    }

    /** Partie en cours dans cette exposition : proposée dès l'arrivée, et l'avatar avance sur la ligne de ce jeu. */
    reprendreDepuisLeDepart({ reprendre }, index) {
        const rang = this.rangDuJeu(reprendre?.etape);
        if (rang < 0 || !index[reprendre.etape]?.lancable) return;
        this.proposerDeReprendre(this.reprendreTarget, reprendre.etape, index[reprendre.etape]);
        this.ligneDuJoueur = this.ligneDe(rang);
        if (this.chemin) this.chemin.ligneDuJoueur = this.ligneDuJoueur;
    }
}
