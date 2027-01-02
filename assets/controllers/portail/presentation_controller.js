import { Controller } from '@hotwired/stimulus';
import { SINUS } from '../../portail/chemin/camera.js';
import { rayonCouvrant } from '../../portail/chemin/scene.js';
import { api, estUnCompte, etapesDeLaPage, etatPresence, ouvrirJeu, pageDExposition, pastille, progressionDuJoueur, textesPresence } from '../../portail/navinum.js';
import { suivreChemin } from '../../portail/fiche.js';
import { montresAEtape, nombreAu, phrasePresence } from '../../portail/presence.js';
import { boutonsJeu, detailJeu, estInterrompu, etatJeu, jeuAttendu, memesImages, quiJoue, texteGains } from '../../portail/progression.js';
import { partieDeRetour } from '../../portail/retour.js';

/*
 * Présentation d'un jeu (#602), en plein écran sur la page de son exposition : texte, images, seul ou à plusieurs, joueurs en
 * ce moment, et Jouer (« Reprendre » et « Nouvelle partie » pour une partie en cours, #540). L'anneau de la scène touchée
 * grandit jusqu'à remplir l'écran. C'est une affiche, suivie d'un chemin en pointillés qui s'allume au défilement (#705) ; à la fermeture (bouton retour, Échap, Précédent), il se referme sur elle.
 *
 * Ouverte, la page a l'adresse de l'étape, celle des QR codes : on peut la partager et la recharger, et Précédent la ferme.
 * Arrivé par cette adresse (`data-ouverte`), le visiteur trouve la présentation déjà ouverte et remplie par le serveur.
 * Lien d'une partie ouverte (#499, `?nvouverte=<id>`) : le bouton devient « Rejoindre la partie », et le jeu y fait entrer le joueur.
 */
/** Anneau de départ quand le jeu n'a pas de scène dessinée (liste), en px. */
const RAYON_LIEN = 22;

export default class extends Controller {
    static targets = [
        'lien', 'fenetre', 'nom', 'affiche', 'parcours', 'titre', 'duree', 'joueurs', 'images', 'chemin', 'modele', 'detail', 'synopsis', 'description',
        'presents', 'pastilles', 'nombre', 'qui', 'action', 'nouvelle', 'compte', 'compteTexte', 'erreur',
    ];

    static values = { exposition: String, titre: String };

    async connect() {
        this.index = etapesDeLaPage();
        this.progression = null;
        this.choisie = null;
        this.enRetour = false;
        const { ouverte } = this.element.dataset;
        if (this.index[ouverte]) this.ouvrir(ouverte, { anneau: false });
        if (!api.auth.joueur()) return;
        this.progression = await progressionDuJoueur();
        if (!this.choisie) return;
        this.montrerEtat();
        this.montrerPresents();
        // Revenu d'une partie qui a rapporté : la présentation se referme, et la scène montre les gains (portail--exposition)
        if (this.choisie === partieDeRetour()?.etape && texteGains(this.progression?.gains)) this.fermer();
    }

    disconnect() {
        this.arreterChemin?.();
    }

    /** Page de l'exposition, qui dessine les scènes : contrôleur portail--exposition ou portail--carte (#876), sur le même élément. */
    get page() {
        return pageDExposition(this.application, this.element);
    }

    /** La page en carte ouvre et ferme la présentation à sa façon : sa caméra plonge vers le lieu. */
    get sansAnneau() {
        return this.sansAnimation || Boolean(this.page?.sansAnneau);
    }

    get sansAnimation() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    lienDe(id) {
        return this.lienTargets.find((lien) => lien.dataset.etapeId === id);
    }

    /** Jeu touché : sa présentation s'ouvre, sous l'adresse de son étape. */
    choisir(event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return; // ouvert dans un autre onglet
        event.preventDefault();
        this.presenter(event.currentTarget);
    }

    /** Présente le jeu d'un lien (`data-etape-id`). */
    presenter(lien) {
        const id = lien.dataset.etapeId;
        if (this.choisie === id) return;
        window.history.pushState({ ...window.history.state, jeu: id }, '', lien.href);
        this.ouvrir(id);
    }

    ouvrir(id, { anneau = true } = {}) {
        const fenetre = this.fenetreTarget;
        this.choisie = id;
        this.element.dataset.ouverte = id;
        document.title = `${this.index[id].titre} · Navinum`;
        this.remplir(id);
        fenetre.classList.remove('portail-presentation--ferme');
        if (!fenetre.matches(':modal')) {
            this.lienDe(id)?.focus({ preventScroll: true }); // le jeu retrouve le focus à la fermeture
            fenetre.removeAttribute('open'); // montrée par le serveur avant l'arrivée du script
            fenetre.showModal();
        }
        const defile = fenetre.querySelector('.portail-presentation-defile');
        defile.scrollTop = 0;
        this.arreterChemin?.();
        this.arreterChemin = suivreChemin(defile, this.cheminTarget);
        if (!anneau || this.sansAnneau) return this.page?.couvrir(true);
        this.viser(id);
        fenetre.classList.add('portail-presentation--ouvre');
    }

    /** Ferme : Précédent si la présentation a été ouverte ici, sinon l'adresse devient celle de l'exposition. */
    fermer(event) {
        event?.preventDefault();
        if (!this.choisie || this.enRetour) return;
        if (window.history.state?.jeu) {
            this.enRetour = true; // un seul pas : le navigateur peut annoncer la même fermeture deux fois
            window.history.back(); // la suite dans `revenir`
            return;
        }
        window.history.replaceState(window.history.state, '', this.expositionValue);
        this.refermer();
    }

    refermer() {
        const fenetre = this.fenetreTarget;
        const id = this.choisie;
        this.arreterChemin?.();
        this.arreterChemin = null;
        this.choisie = null;
        delete this.element.dataset.ouverte;
        document.title = this.titreValue;
        this.page?.couvrir(false);
        fenetre.classList.remove('portail-presentation--ouvre');
        if (!fenetre.open) return;
        if (this.sansAnneau) {
            fenetre.close();
            return this.lienDe(id)?.focus({ preventScroll: true });
        }
        this.viser(id);
        fenetre.classList.add('portail-presentation--ferme');
    }

    /** Précédent ou Suivant : l'adresse a changé, la présentation la suit. */
    revenir({ state }) {
        this.enRetour = false;
        const id = this.index[state?.jeu] ? state.jeu : null;
        if (id === this.choisie) return;
        if (id) this.ouvrir(id);
        else this.refermer();
    }

    /** Échap, ou Retour d'Android : l'anneau se referme, au lieu de la fermeture sèche du navigateur. */
    annuler(event) {
        if (event.target !== this.fenetreTarget) return;
        event.preventDefault();
        this.fermer();
    }

    /** Fermée par le navigateur lui-même, qui ne laisse pas toujours annuler. */
    fermee(event) {
        if (event.target === this.fenetreTarget) this.fermer();
    }

    finAnimation({ target }) {
        const fenetre = this.fenetreTarget;
        if (target !== fenetre) return;
        fenetre.classList.remove('portail-presentation--ouvre', 'portail-presentation--ferme');
        if (this.choisie) this.page?.couvrir(true);
        else fenetre.close();
    }

    /** Place l'anneau sur la scène du jeu, ou sur son lien si elle n'est pas dessinée. */
    viser(id) {
        const [largeur, hauteur] = [window.innerWidth, window.innerHeight];
        let cercle = this.page?.cercleDe(id);
        if (!cercle) {
            const cadre = this.lienDe(id)?.getBoundingClientRect() ?? { left: 0, top: 0, width: largeur, height: hauteur };
            cercle = { x: cadre.left + cadre.width / 2, y: cadre.top + cadre.height / 2, rayon: RAYON_LIEN };
        }
        const { x, y, rayon } = cercle;
        const valeurs = { x, y, depart: rayon, fin: rayonCouvrant(x, y, largeur, hauteur) };
        for (const [nom, valeur] of Object.entries(valeurs)) this.fenetreTarget.style.setProperty(`--portail-anneau-${nom}`, `${Math.round(valeur)}px`);
        this.fenetreTarget.style.setProperty('--portail-anneau-sinus', SINUS.toFixed(3));
        const lien = this.lienDe(id);
        if (lien) this.fenetreTarget.style.setProperty('--portail-ligne', getComputedStyle(lien).getPropertyValue('--portail-ligne'));
    }

    remplir(id) {
        const jeu = this.index[id];
        for (const champ of ['parcours', 'duree', 'joueurs', 'synopsis', 'description']) this.ecrire(this[`${champ}Target`], jeu[champ]);
        this.nomTarget.textContent = jeu.titre;
        const { affiche } = jeu;
        const [titre, sousTitre] = this.titreTarget.children;
        titre.textContent = affiche.titre;
        this.ecrire(sousTitre, affiche.sousTitre);
        this.titreTarget.style.setProperty('--mot', affiche.mot);
        this.titreTarget.style.setProperty('--longueur', affiche.longueur);
        this.poser(this.afficheTarget, affiche.image ? [affiche.image] : [], { fetchPriority: 'high' });
        this.poser(this.imagesTarget, jeu.images, { loading: 'lazy' });
        this.remplirChemin(id);
        this.erreurTarget.hidden = true;
        this.compteTarget.hidden = Boolean(api.auth.joueur()) || !jeu.lancable;
        this.compteTexteTargets.forEach((texte) => { texte.hidden = (texte.dataset.pour === 'successif') !== Boolean(jeu.successif); });
        this.montrerEtat();
        this.montrerPresents();
        this.page?.montrerPartiesDuJeu();
    }

    /** Images d'un bloc, caché s'il n'y en a pas ; déjà affichées, elles restent en place. */
    poser(bloc, images, options) {
        const vues = [...bloc.children].map((image) => ({ adresse: image.getAttribute('src'), texteAlternatif: image.alt }));
        if (!memesImages(vues, images)) {
            bloc.replaceChildren(...images.map(({ adresse, texteAlternatif }) => Object.assign(document.createElement('img'), options, { alt: texteAlternatif, src: adresse })));
        }
        bloc.hidden = !images.length;
    }

    /** Chemin du jeu (#705), depuis son modèle ; celui du jeu montré par le serveur est déjà en place. */
    remplirChemin(id) {
        const chemin = this.cheminTarget;
        if (chemin.dataset.jeu === id) return;
        const modele = this.modeleTargets.find((element) => element.dataset.jeu === id);
        chemin.replaceChildren(...(modele ? [modele.content.cloneNode(true)] : []));
        chemin.dataset.jeu = id;
        chemin.hidden = !modele;
    }

    ecrire(cible, texte) {
        cible.textContent = texte || '';
        cible.hidden = !texte;
    }

    /** Partie ouverte désignée par l'adresse ; elle n'y est plus dès qu'un autre jeu est choisi ou la présentation fermée. */
    get partieOuverte() {
        return api.multijoueur.idPartieOuverte();
    }

    /** Ce qui dépend du joueur : ses parties, « Jouer », « Reprendre » ou « Rejouer ». */
    montrerEtat() {
        const jeu = this.index[this.choisie];
        const etat = etatJeu(this.choisie, jeu, this.progression);
        this.ecrire(this.detailTarget, detailJeu(etat, this.progression?.etapes[this.choisie], jeuAttendu(jeu, this.progression)));
        const { action, nouvelle } = boutonsJeu(etat, Boolean(this.partieOuverte), estInterrompu(this.choisie, this.progression));
        this.ecrire(this.actionTarget, action);
        this.nouvelleTarget.hidden = !nouvelle;
        const finis = this.progression?.niveauxFinis ?? [];
        this.cheminTarget.querySelectorAll('[data-verrou]').forEach((verrou) => { verrou.hidden = finis.includes(verrou.dataset.verrou); });
    }

    /**
     * Les autres joueurs en ce moment à cette étape (#400, #703), jamais soi-même : le nombre pour tous ; pour un compte, les avatars et pseudos de ceux qui se
     * montrent (les autres sont seulement comptés).
     */
    montrerPresents() {
        if (!this.choisie) return;
        const { nombres, visibles } = etatPresence();
        const nombre = nombres?.disponible ? nombreAu(nombres, 'etape', this.choisie) : 0;
        // Pas encore ouvert à ce joueur (#818) : ceux qui y jouent, sans l'inviter à lancer une partie
        const ferme = ['verrou', 'apres'].includes(etatJeu(this.choisie, this.index[this.choisie], this.progression));
        this.presentsTarget.hidden = !nombres?.disponible || !this.index[this.choisie].lancable || (ferme && !nombre);
        if (this.presentsTarget.hidden) return;
        const liste = estUnCompte() && visibles ? montresAEtape(nombre, visibles, this.choisie) : null;
        this.pastillesTarget.replaceChildren(...(liste ?? []).slice(0, 3).map((joueur) => pastille(joueur, 'portail-pastille portail-pastille--petite')));
        this.pastillesTarget.hidden = !liste?.length;
        this.ecrire(this.nombreTarget, nombre && phrasePresence(textesPresence(), 'etape', nombre));
        const invitation = "Personne n'y joue en ce moment. Lance une partie, d'autres pourront te rejoindre.";
        this.ecrire(this.quiTarget, nombre ? liste && quiJoue(liste.map((joueur) => joueur.pseudo), Math.max(0, nombre - liste.length)) : invitation);
    }

    /**
     * « Nouvelle partie » d'une étape en cours (#540) : le jeu s'ouvre avec `?nvnouvelle=1`, il quitte la partie gardée
     * au lieu de la reprendre et montre son entrée.
     */
    nouvellePartie(event) {
        return this.jouer(event, true);
    }

    /** Lance le jeu, avec le joueur de l'appareil s'il y en a un ; sinon, le jeu demandera un pseudo. */
    async jouer({ currentTarget: bouton }, nouvelle = false) {
        if (!this.choisie || api.boutons.estOccupe(bouton)) return;
        this.erreurTarget.hidden = true;
        try {
            await api.boutons.occuper(bouton, async () => {
                await api.auth.reprendre().catch(() => null);
                await ouvrirJeu(this.choisie, { exposition: this.element.dataset.exposition, nouvelle, ouverte: this.partieOuverte });
            }, { garder: true });
        } catch (error) {
            const { titre, message } = window.NavinumAPI.erreurs.decrire(error);
            this.ecrire(this.erreurTarget, `${titre} : ${message}`);
        }
    }
}
