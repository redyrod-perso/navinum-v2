import { Controller } from '@hotwired/stimulus';
import { Chemin } from './chemin/chemin.js';
import { largeurEtiquette, placerEtiquette } from './chemin/etiquette.js';
import { seRecouvrent } from './chemin/halte.js';
import { vueDeScene } from './chemin/scene.js';
import { repartirPresents } from './chemin/visiteurs.js';
import { dessinerJeton } from './jeton.js';
import { api, EN_APERCU, etapesDeLaPage, etatPresence, ouvrirJeu, pastille, pastilleHorloge, progressionDuJoueur, reglages } from './navinum.js';
import { aRejoindre, detailPartie, nombreOuvrable, nombreParties, partiesAttendent, partiesDe, placesPartie, proposerParties, quiAttend, rendezVousDe, sansHote, texteParties } from './parties.js';
import { aiguilles, annonce, compteARebours, prochain } from './rendez_vous.js';

/*
 * Page du portail dessinée comme un chemin (#600, #601) : ce que l'accueil et la page d'une exposition ont en commun. Le
 * serveur rend une liste de liens, complète sans JavaScript ; cette classe dessine le chemin (assets/portail/chemin/) et
 * pose chaque texte (cible `scene`, dans l'ordre des scènes, `data-scene` au format du catalogue) à côté de sa scène.
 * Aussi : place gardée dans l'historique, visiteurs présents, joueur et partie à reprendre, parties ouvertes à rejoindre
 * (#500), prochains rendez-vous et leur compte à rebours (#501), fenêtre « Liste ».
 *
 * Une page l'étend, remplit `this.scenes` (`lireScenes()`), puis appelle `demarrer()`.
 */
/** Avancée qui sépare le visiteur d'une scène dont le texte complet s'affiche. */
const DEVANT = 0.5;
/** Attente après le dernier mouvement avant de noter la place du visiteur (ms). */
const PAUSE = 200;
const SANS_TAILLE = { largeur: 0, hauteur: 0 };

export class PageChemin extends Controller {
    static targets = [
        'toile', 'espace', 'scene', 'texteProgression', 'reprendre', 'erreur', 'liste',
        'partie', 'partiesNombre', 'choix', 'choixListe', 'invitation', 'invitationTitre', 'invitationErreur', 'annonceRendezVous',
    ];
    static classes = ['anime', 'simple'];
    static values = { rendezVous: Array };

    disconnect() {
        this.arretParties?.();
        clearInterval(this.battement);
        this.arreter();
    }

    /** Scènes de la page, au format du moteur. */
    lireScenes() {
        return this.sceneTargets.map((el) => ({ ...JSON.parse(el.dataset.scene), progression: [] }));
    }

    /** Textes posés sur le chemin, à mesurer ; une page y ajoute les siens. */
    get textes() {
        return this.sceneTargets;
    }

    /**
     * Dessine le chemin. Sans canvas, la liste rendue par le serveur reste.
     * @param {Object} options - celles de `Chemin` propres à la page
     */
    demarrer(options) {
        this.element.classList.remove(this.simpleClass);
        this.element.classList.add(this.animeClass); // avant le moteur : il mesure la toile affichée
        this.tailles = new Map();
        this.plan = null;
        this.chemin = new Chemin(this.toileTarget, {
            scenes: this.scenes,
            espace: this.espaceTarget,
            auDessin: (etat) => this.placer(etat),
            auToucher: (rang) => this.toucher(rang),
            auToucherPartie: (rang) => this.boutonPartie(rang).click(),
            depart: this.placeNotee(),
            ...options,
        });
        if (!this.chemin.ctx) {
            this.chemin = null;
            this.rendreLaListe();
            return;
        }
        this.observateur = new ResizeObserver((entrees) => this.mesurer(entrees));
        this.textes.forEach((el) => this.observateur.observe(el));
        // La place est rendue par avancée, et non en px : elle reste bonne si le téléphone a été tourné entre-temps
        window.history.scrollRestoration = 'manual';
        this.montrerPresents();
        this.montrerJoueur();
    }

    arreter() {
        this.observateur?.disconnect();
        clearTimeout(this.pause);
        window.history.scrollRestoration = 'auto';
        this.chemin?.arreter();
        this.chemin = null;
    }

    /** La page redevient la liste rendue par le serveur : les textes quittent la place que le chemin leur donnait. */
    rendreLaListe() {
        this.element.classList.remove(this.animeClass);
        this.element.classList.add(this.simpleClass);
        [this.espaceTarget, ...this.textes].forEach((el) => el.removeAttribute('style'));
    }

    /** Tailles des textes, relues seulement quand elles changent : les lire à chaque image ralentirait le dessin. */
    mesurer(entrees) {
        for (const { target } of entrees) {
            const greffe = target.querySelector('.portail-greffe:not([hidden])')?.offsetTop ?? null;
            this.tailles.set(target, { largeur: target.offsetWidth, hauteur: target.offsetHeight, greffe });
        }
        this.chemin?.demander();
    }

    taille(el) {
        return this.tailles.get(el) ?? SANS_TAILLE;
    }

    /** Pose un texte à l'écran ; à peine visible, il ne se touche plus. */
    poser(el, { x, y }, opacite, cachee) {
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.style.opacity = opacite.toFixed(2);
        el.classList.toggle(cachee, opacite <= 0.3);
    }

    /**
     * Pose les textes propres à une page, avant ceux des scènes.
     * @returns {Array<{x: number, y: number, largeur: number, hauteur: number, opacite: number}>} ceux qui passent
     *   par-dessus : le texte d'une scène dessous s'efface, au lieu de se mêler au leur
     */
    placerAutres() {
        return [];
    }

    /** Après chaque image du chemin : chaque texte suit sa scène. */
    placer(etat) {
        const { plan, vue, avancee, etats } = etat;
        const nouveauPlan = plan !== this.plan;
        this.plan = plan;
        const dessus = this.placerAutres(etat, nouveauPlan);
        this.sceneTargets.forEach((el, rang) => {
            const scene = plan.scenes[rang];
            if (nouveauPlan) {
                el.style.width = `${largeurEtiquette(vue, scene)}px`;
                const place = scene.texte?.place ?? 'cote';
                el.classList.toggle('portail-scene--gauche', place === 'cote' && scene.cote < 0);
                el.classList.toggle('portail-scene--centre', place !== 'cote');
            }
            const place = placerEtiquette(vue, scene, this.taille(el));
            const couvert = dessus.filter((texte) => seRecouvrent(texte, { ...place, ...this.taille(el) })).map((texte) => texte.opacite);
            const opacite = place.opacite * (1 - Math.max(0, ...couvert));
            this.poser(el, place, opacite * (etats[rang].ouverture > 0 ? 1 : 0.7), 'portail-scene--cachee');
            el.classList.toggle('portail-scene--devant', Math.abs(avancee - scene.v) < DEVANT);
        });
        this.element.classList.toggle('portail-accueil--parti', avancee > 0.1);
        if (avancee !== this.avancee) {
            this.avancee = avancee;
            clearTimeout(this.pause);
            this.pause = setTimeout(() => this.noterPlace(), PAUSE);
        }
    }

    /** Place notée à la visite précédente, si le visiteur y revient ; un lien vers la page, lui, mène au départ. */
    placeNotee() {
        const [navigation] = performance.getEntriesByType('navigation');
        const place = window.history.state?.avancee;
        return ['back_forward', 'reload'].includes(navigation?.type) && Number.isFinite(place) ? place : null;
    }

    /** Garde la place du visiteur dans l'historique : le bouton Précédent et un rechargement y ramènent. */
    noterPlace(avancee = this.avancee) {
        window.history.replaceState({ ...window.history.state, avancee }, '');
    }

    /** Une fenêtre recouvre toute la page, ou vient de la découvrir : le chemin n'est plus dessiné dessous. */
    couvrir(couverte) {
        this.chemin?.couvrir(couverte);
    }

    /** Anneau d'une scène à l'écran, en px ; null sans le dessin. */
    cercle(rang) {
        const scene = this.chemin?.plan.scenes[rang];
        if (!scene) return null;
        const { centreX: x, centreY: y, echelle } = vueDeScene(this.chemin.vue, scene);
        return { x, y, rayon: scene.rayon * echelle };
    }

    /** Précédent sans changer de page (après « Revenir au départ »). */
    revenir({ state }) {
        if (Number.isFinite(state?.avancee)) this.chemin?.allerA(state.avancee);
    }

    /** Scène touchée sur la toile : comme son lien, ou on s'en approche si elle est encore fermée. */
    toucher(rang) {
        if (this.chemin.etats[rang].ouverture > 0) this.ouvrirScene(rang);
        else this.chemin.allerAScene(rang);
    }

    ouvrirScene(rang) {
        this.sceneTargets[rang].querySelector('.portail-scene-lien')?.click();
    }

    /** Lien survolé ou choisi au clavier : sa scène est mise en valeur ; au clavier, on va devant elle. */
    designer(event) {
        const rang = this.sceneTargets.indexOf(event.currentTarget);
        this.chemin?.designer(rang);
        if (event.type === 'focusin' && event.target.matches(':focus-visible')) this.chemin?.allerAScene(rang);
    }

    oublier() {
        this.chemin?.designer(-1);
    }

    /**
     * Visiteurs présents autour de chaque scène (`data-exposition`, ou `data-etape` : les autres joueurs, #703) : un pion pour ceux qui se
     * montrent (lus pour un compte seulement), une lumière anonyme pour les autres. Le nombre est écrit dans la page.
     */
    montrerPresents() {
        if (!this.chemin) return;
        const { nombres, visibles } = etatPresence();
        this.sceneTargets.forEach((el, rang) => {
            const lieu = el.dataset.exposition ? 'expositions' : 'etapes';
            const id = el.dataset.exposition ?? el.dataset.etape;
            const nombre = nombres?.disponible ? nombres[lieu]?.[id] ?? 0 : 0;
            const ici = nombre ? (visibles?.joueurs ?? []).filter((joueur) => joueur[lieu]?.includes(id)) : [];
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
                this.chemin?.demander();
            });
        }
        return this.pions.get(cle);
    }

    /** Ce qui attend sur le bord de la scène : l'hôte, ou l'horloge d'un rendez-vous où personne n'est arrivé. */
    pionDePartie(partie) {
        return sansHote(partie) ? { jeton: null, heure: aiguilles(partie.rendezVous.heure) } : this.pion(partie.hote);
    }

    /** Progression du joueur connecté ; null : visiteur sans joueur. */
    lireProgression() {
        return api.auth.joueur() ? progressionDuJoueur() : Promise.resolve(null);
    }

    /** Avatar du joueur connecté, qui avance sur le chemin. */
    async montrerJoueur() {
        const { chemin } = this;
        if (!(await this.lireProgression())) return;
        chemin.joueur = await dessinerJeton(api.auth.joueur());
        chemin.demander();
    }

    /** Montre le bouton « Reprendre » de la partie en cours. */
    proposerDeReprendre(bouton, id, etape) {
        bouton.querySelector('[data-titre]').textContent = etape.titre;
        bouton.dataset.etape = id;
        bouton.hidden = false;
    }

    /** Reprend la partie en cours. */
    reprendre({ currentTarget: bouton }) {
        return this.lancer(bouton, bouton.dataset.etape);
    }

    /**
     * Lance un jeu depuis un bouton de la page, dans l'exposition où il est montré (#611) ; `options` : voir `ouvrirJeu` ;
     * `erreur` : où écrire un échec.
     */
    lancer(bouton, etape, options, erreur = this.erreurTarget) {
        const exposition = bouton.closest('[data-exposition]')?.dataset.exposition;
        return this.occuper(bouton, erreur, () => ouvrirJeu(etape, { exposition, ...options }), { garder: true });
    }

    /** Fait l'action d'un bouton, une fois à la fois ; un échec s'écrit dans `erreur`. `garder` : la page s'en va, il reste en cours. */
    async occuper(bouton, erreur, action, { garder = false } = {}) {
        if (!api.boutons.estOccupe(bouton)) erreur.hidden = true;
        try {
            await api.boutons.occuper(bouton, action, { garder });
        } catch (error) {
            const { titre, message } = window.NavinumAPI.erreurs.decrire(error);
            erreur.textContent = `${titre} : ${message}`;
            erreur.hidden = false;
        }
    }

    /**
     * Suit les parties ouvertes aux autres visiteurs (#500), en direct : leur nombre pour tous, en bas de l'écran ; pour un
     * compte qui se montre aux autres, chacune est aussi greffée sur la scène de son exposition ou de son jeu.
     * @param {{exposition?: string}} [filtre]
     */
    suivreParties(filtre = {}) {
        if (EN_APERCU) return;
        this.arretParties = api.multijoueur.ouvertes.suivre(filtre, (liste) => this.montrerParties(liste));
        this.suivreRendezVous();
    }

    /** Annonce les rendez-vous à venir (#501) et fait avancer leur compte à rebours, à l'heure du serveur. */
    suivreRendezVous() {
        clearInterval(this.battement);
        this.montrerRendezVous();
        // Sans rendez-vous dans la page, une partie de rendez-vous peut encore s'ouvrir : son texte suit la liste, chaque minute
        if (!this.rendezVousValue.length) return;
        this.battement = setInterval(() => { if (!document.hidden) this.montrerRendezVous(); }, 1000);
        api.horloge.synchroniser({ mesures: 1 });
    }

    /**
     * Sur chaque scène sans partie à rejoindre, le prochain rendez-vous de son exposition ou de son jeu : une horloge sur le
     * bord et son annonce. La partie d'un rendez-vous, elle, porte l'heure dans son propre texte.
     */
    montrerRendezVous() {
        this.etapes ??= etapesDeLaPage(); // relue une fois : on repasse ici chaque seconde
        const { etapes } = this;
        const maintenant = api.horloge.maintenant();
        const secondes = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const rebours = ({ heure, compteARebours: montre }) => (montre ? compteARebours(heure, maintenant, secondes) : '');
        let change = false;
        this.sceneTargets.forEach((el, rang) => {
            const cible = this.annonceRendezVousTargets.find((annonceEl) => el.contains(annonceEl));
            if (!cible) return; // départ d'une exposition
            const ici = this.cellesDe(el, this.rendezVousValue, etapes);
            const [partie, ...autres] = this.parties?.[rang] ?? [];
            const choisi = partie ? undefined : prochain(ici, this.partiesParEtape, maintenant);
            const heure = choisi?.heure ?? null;
            if (heure !== (cible.dataset.heure ?? null)) {
                change = true;
                if (heure) cible.dataset.heure = heure;
                else delete cible.dataset.heure;
                this.scenes[rang].rendezVous = heure && aiguilles(heure);
            }
            cible.hidden = !choisi;
            if (choisi) this.ecrireChamps(cible, { texte: annonce(choisi, maintenant), rebours: rebours(choisi) });
            if (!partie?.rendezVous || autres.length) return;
            const prevu = ici.find((r) => r.etape === partie.etape && Date.parse(r.heure) === Date.parse(partie.rendezVous.heure));
            this.ecrireChamps(this.boutonPartie(rang), sansHote(partie)
                ? { texte: annonce(partie.rendezVous, maintenant), rebours: prevu ? rebours(prevu) : '' }
                : { rebours: rendezVousDe(partie.rendezVous, maintenant) });
        });
        if (change) this.chemin?.demander();
    }

    /** Écrit des textes dans leurs champs, seulement ceux qui changent : le compte à rebours repasse chaque seconde. */
    ecrireChamps(el, textes) {
        for (const [champ, texte] of Object.entries(textes)) {
            const cible = el.querySelector(`[data-champ="${champ}"]`);
            if (cible.textContent !== texte) cible.textContent = texte;
        }
    }

    /** Étapes d'une scène : la sienne, ou celles de son exposition ou de son lieu (`data-etapes`). */
    jeuxDe({ dataset }) {
        return dataset.etape ? [dataset.etape] : JSON.parse(dataset.etapes ?? '[]');
    }

    /** Parmi des parties ou des rendez-vous, ceux d'une scène : de son exposition, sinon de ses jeux. */
    cellesDe(el, parties, etapes) {
        const { exposition } = el.dataset;
        return exposition ? partiesDe(parties, 'exposition', exposition, etapes) : this.jeuxDe(el).flatMap((etape) => partiesDe(parties, 'etape', etape, etapes));
    }

    montrerParties({ acces, parEtape, parties }) {
        const etapes = etapesDeLaPage();
        this.accesParties = acces;
        this.partiesParEtape = parEtape;
        this.parties = this.sceneTargets.map((el, rang) => {
            const ici = this.cellesDe(el, parties, etapes);
            const bouton = this.boutonPartie(rang);
            if (!bouton) return []; // départ d'une exposition
            this.scenes[rang].partie = ici.length ? this.pionDePartie(ici[0]) : null;
            bouton.hidden = !ici.length;
            if (!ici.length) return ici;
            const textes = { rebours: '', ...texteParties(ici, api.horloge.maintenant()) };
            if (!el.dataset.exposition && this.jeuxDe(el).length === 1) textes.jeu = ''; // la scène porte déjà le nom du jeu
            this.ecrireChamps(bouton, textes);
            if (ici.length > 1) bouton.setAttribute('aria-haspopup', 'dialog');
            else bouton.removeAttribute('aria-haspopup');
            return ici;
        });
        const montrees = this.sceneTargets.map(({ dataset }) => ({ mode: dataset.mode, ids: this.jeuxDe({ dataset }) }));
        const nombre = nombreParties(parEtape, montrees.flatMap(({ ids }) => ids), etapes);
        const ouvrable = nombreOuvrable(reglages.mode, montrees.map(({ mode, ids }) => ({ mode, nombre: nombreParties(parEtape, ids, etapes) })));
        this.ecrireNombre(this.partiesNombreTarget, nombre, aRejoindre(nombre), { ouvrable });
        if (nombre) this.invitationTitreTarget.textContent = partiesAttendent(nombre);
        this.montrerRendezVous();
        if (this.choixTarget.open) this.remplirChoix();
        this.chemin?.demander();
    }

    /** Nombre de parties, dans un bouton (`choisirPartie`) ; pas ouvrable (sur place, #504, #313) : le nombre seul (`simple`). */
    ecrireNombre(el, nombre, texte, { ouvrable, simple = texte }) {
        el.hidden = !nombre;
        this.boutonsNombre ??= new Map();
        if (!this.boutonsNombre.has(el)) this.boutonsNombre.set(el, el.querySelector('button'));
        const bouton = this.boutonsNombre.get(el); // gardé : il revient si une partie s'ouvre dans une exposition en ligne
        (ouvrable ? bouton : el).textContent = ouvrable ? texte : simple;
        if (ouvrable && !el.contains(bouton)) el.replaceChildren(bouton);
    }

    boutonPartie(rang) {
        return this.partieTargets.find((bouton) => this.sceneTargets[rang].contains(bouton));
    }

    /** « Rejoindre » : le jeu s'ouvre dans la partie ; plusieurs parties sur la même scène : une fenêtre pour choisir. */
    rejoindre({ currentTarget: bouton }) {
        const rang = this.sceneTargets.findIndex((el) => el.contains(bouton));
        const [partie, ...autres] = this.parties[rang];
        if (!autres.length) return this.lancer(bouton, partie.etape, { ouverte: partie.id });
        this.ouvrirChoix(rang);
    }

    /** Nombre de parties touché : toutes celles de la page, ou comment les voir pour un visiteur qui ne le peut pas. */
    choisirPartie() {
        if (this.accesParties === 'ouvert') return this.ouvrirChoix(null);
        for (const el of this.invitationTarget.querySelectorAll('[data-acces]')) el.hidden = el.dataset.acces !== this.accesParties;
        this.invitationErreurTarget.hidden = true;
        this.invitationTarget.showModal();
    }

    /** @param {?number} rang - scène dont on montre les parties ; null : toutes */
    ouvrirChoix(rang) {
        this.rangChoix = rang;
        this.remplirChoix();
        this.choixTarget.showModal();
    }

    /** Parties à choisir, tenues à jour fenêtre ouverte ; plus aucune partie, elle se ferme. */
    remplirChoix() {
        const parties = this.rangChoix === null ? this.parties.flat() : this.parties[this.rangChoix];
        if (!parties.length) return this.fermerChoix();
        this.listerParties(this.choixListeTarget, parties, (partie) => {
            this.fermerChoix(); // une erreur s'écrit sur la page, sous la fenêtre
            this.lancer(this.boutonPartie(this.parties.findIndex((ici) => ici.includes(partie))), partie.etape, { ouverte: partie.id });
        });
    }

    /** Remplit une liste de parties, avec leur `detail` ; le bouton choisi au clavier le reste. */
    listerParties(liste, parties, rejoindre, detail = (partie) => detailPartie(partie)) {
        const choisie = liste.contains(document.activeElement) ? document.activeElement.dataset.partie : '';
        liste.replaceChildren(...parties.map((partie) => this.lignePartie(partie, rejoindre, detail)));
        liste.querySelector(`[data-partie="${CSS.escape(choisie ?? '')}"]`)?.focus();
    }

    lignePartie(partie, rejoindre, detail) {
        const creer = (balise, className, textContent) => Object.assign(document.createElement(balise), { className, textContent });
        const texte = creer('span', 'portail-joueur-texte', '');
        texte.append(creer('span', 'portail-joueur-pseudo', quiAttend(partie)), creer('span', 'nv-petit nv-doux', detail(partie)));
        const bouton = creer('button', 'nv-bouton nv-bouton--principal', 'Rejoindre');
        bouton.type = 'button';
        bouton.dataset.partie = partie.id;
        const libre = sansHote(partie);
        bouton.setAttribute('aria-label', libre ? `Rejoindre : ${partie.rendezVous.titre}` : `Rejoindre la partie de ${partie.hote.pseudo}`);
        bouton.addEventListener('click', () => rejoindre(partie, bouton));
        const ligne = creer('li', 'portail-joueur-ligne', '');
        ligne.append(libre ? pastilleHorloge() : pastille(partie.hote), texte, bouton);
        return ligne;
    }

    fermerChoix() {
        this.choixTarget.close();
    }

    /** « Me montrer aux autres » : noté dans le profil, puis les parties apparaissent. */
    seMontrer({ currentTarget: bouton }) {
        return this.occuper(bouton, this.invitationErreurTarget, async () => {
            await api.multijoueur.ouvertes.seMontrer();
            await this.arretParties.relire();
            this.fermerInvitation();
        });
    }

    fermerInvitation() {
        this.invitationTarget.close();
    }

    ouvrirListe() {
        this.listeTarget.showModal();
    }

    fermerListe() {
        this.listeTarget.close();
    }

    /** Clic sur le fond, hors de la fenêtre. */
    clicFond({ target }) {
        if (target instanceof HTMLDialogElement) target.close();
    }
}

/** Page d'une exposition, en chemin (#601) ou en carte (#876) : en plus, les parties ouvertes du jeu présenté. */
export class PageDExposition extends PageChemin {
    static targets = ['partiesJeu', 'partiesJeuListe', 'partiesJeuNombre', 'erreurJeu'];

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
}
