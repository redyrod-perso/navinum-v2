import { creerCarteFixe } from '../../portail/carte/carte-fixe.js';
import { ranger } from '../../portail/carte/etiquettes.js';
import { actionDuJeu, dernierLieu, etatDuLieu, intitule, jeuConseille, texteDuLieu } from '../../portail/carte/lieux.js';
import { creerMaquette } from '../../portail/carte/maquette.js';
import { borner, lisser, melanger } from '../../portail/carte/outils.js';
import { preparerTour } from '../../portail/carte/tour.js';
import { api, EN_APERCU, etapesDeLaPage } from '../../portail/navinum.js';
import { PageDExposition } from '../../portail/page_chemin.js';
import { estInterrompu, etatJeu, jeuAttendu, progressionExposition, texteGains, texteJeu } from '../../portail/progression.js';
import { partieDeRetour } from '../../portail/retour.js';

/*
 * Page d'une exposition montrée « en carte » (#876) : ses parcours sont des lieux, et le défilement mène de l'un au suivant. Le serveur rend une
 * liste de liens, complète sans JavaScript ; ce contrôleur y pose les mêmes textes sur la carte. Un seul lieu est choisi à la fois : son nom
 * en grand, et sa fiche avec ses jeux. « Partir » plonge vers lui, puis ouvre la présentation du jeu (portail--presentation, même élément).
 *
 * Deux dessins (`this.maquette` ou non) : la carte en relief, ou la carte fixe, vue de haut, en mouvements réduits, sans 3D ou sur un appareil trop
 * lent. Parties, rendez-vous et fenêtres viennent de PageChemin, dont le chemin dessiné n'est pas utilisé ici.
 * Chargé seulement sur une page en carte.
 */
/** Attente au plus de la progression du joueur, avant de choisir le lieu où s'ouvre la page (ms). */
const ATTENTE = 1500;
/** Distance du doigt à un repère pour le choisir (px). */
const PORTEE = 46;
/** Zoom de la petite carte ronde. */
const LOUPE = 1.6;
/** Onglet où la carte en relief a déjà été trop lente. */
const CLE_LENT = 'navinum.portail.carte-fixe';

const attendre = (ms) => new Promise((fini) => { setTimeout(fini, ms); });
const rangement = (agir) => { try { return agir(window.sessionStorage); } catch { return null; } };

/* stimulusFetch: 'lazy' */
export default class extends PageDExposition {
    static targets = [
        'nom', 'fiche', 'etat', 'jeu', 'action', 'gains', 'annonce', 'fixe', 'boussoleImage', 'boussoleCone', 'grandeCarte', 'grandeCarteBoite', 'rappel', 'voile', 'outils',
    ];

    static values = { id: String, fond: Object, nombre: Number }; // `nombre` : lieux posés sur la carte, les premiers de la liste

    async connect() {
        this.scenes = this.sceneTargets.map(() => ({}));
        this.lieux = this.sceneTargets.slice(0, this.nombreValue).map((el) => ({ ...JSON.parse(el.dataset.lieu), el, etapes: JSON.parse(el.dataset.etapes) }));
        this.ouverts = this.lieux.filter(({ etapes }) => etapes.length).length; // le lieu « Bientôt » (#877) n'a pas de jeu
        this.index = etapesDeLaPage();
        this.courant = -1;
        this.places = new Map();
        this.hauteurs = this.lieux.map(() => 0);
        this.retour = EN_APERCU ? null : partieDeRetour();
        this.ecouteur = new AbortController();
        this.calme = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.ecouter();
        const progression = this.afficherProgression();
        this.depart = 0;
        await this.dessiner(this.placeDeDepart() ?? this.placeDuJoueur(progression));
        if (this.ecouteur.signal.aborted) return;
        this.suivreParties({ exposition: this.idValue });
    }

    disconnect() {
        this.ecouteur.abort();
        clearTimeout(this.pause);
        this.ranger();
        super.disconnect();
    }

    ecouter() {
        const { signal } = this.ecouteur;
        window.addEventListener('scroll', () => this.defiler(), { passive: true, signal });
        window.addEventListener('keydown', (event) => this.auClavier(event), { signal });
        this.calme.addEventListener('change', () => this.redessiner(), { signal });
        this.toileTarget.addEventListener('click', (event) => this.toucherLaCarte(event), { signal });
        window.addEventListener('resize', () => {
            // La barre d'adresse d'un téléphone, qui va et vient, ne change rien
            if (window.innerWidth === this.taillePage?.[0] && Math.abs(window.innerHeight - this.taillePage[1]) < 110 && window.innerWidth < 1000) return;
            this.mesurer();
        }, { signal });
    }

    // ---------------------------------------------------------------- Lieu où s'ouvre la page

    rangDe(etape) {
        return etape ? this.lieux.findIndex(({ etapes }) => etapes.includes(etape)) : -1;
    }

    /** Place notée, jeu présenté, jeu dont on revient, ou ancre ; null : au joueur de dire. */
    placeDeDepart() {
        const note = this.lieux.findIndex(({ id }) => id === this.lieuNote());
        if (note >= 0) return note;
        const ancre = window.location.hash.replace(/^#(jeu|lieu)-/, '');
        const rangs = [this.element.dataset.ouverte, this.retour?.etape, ancre].map((etape) => this.rangDe(etape));
        const rang = rangs.find((r) => r >= 0) ?? this.lieux.findIndex(({ id }) => id === ancre);
        return rang >= 0 ? rang : null;
    }

    async placeDuJoueur(progression) {
        if (!api.auth.joueur() || EN_APERCU) return 0;
        return dernierLieu(this.lieux.map(({ etapes }) => etapes), await Promise.race([progression, attendre(ATTENTE)]));
    }

    /** Lieu de la visite précédente, si le visiteur y revient (Précédent, rechargement). */
    lieuNote() {
        const [navigation] = performance.getEntriesByType('navigation');
        return ['back_forward', 'reload'].includes(navigation?.type) ? window.history.state?.lieu : null;
    }

    noterPlace() {
        const lieu = this.lieux[this.courant]?.id;
        if (lieu && window.history.state?.lieu !== lieu) window.history.replaceState({ ...window.history.state, lieu }, '');
    }

    revenir({ state }) {
        const rang = this.lieux.findIndex(({ id }) => id === state?.lieu);
        if (rang >= 0 && rang !== this.courant) this.allerA(rang);
    }

    // ---------------------------------------------------------------- Dessin

    /** Carte en relief si l'appareil le permet, sinon carte fixe ; sans l'une ni l'autre, la liste du serveur reste. */
    async dessiner(depart = this.depart) { // peut être encore attendu : la carte se prépare pendant ce temps
        const { carte, adresses } = this.fondValue;
        this.tour = preparerTour(this.lieux, carte);
        const lent = rangement((onglet) => onglet.getItem(CLE_LENT));
        if (!this.calme.matches && !lent) {
            const style = getComputedStyle(this.element), couleur = (nom) => this.enRouge(style.getPropertyValue(nom));
            const maquette = await creerMaquette(this.toileTarget, {
                lieux: this.lieux, fond: this.fondValue, couleurs: { fond: couleur('--nv-fond-profond'), accent: couleur('--nv-accent') },
                cible: () => this.cible(), auDessin: (etat) => this.suivre(etat), auRepos: () => this.auRepos(), abandonner: () => this.passerEnFixe(),
            }).catch((erreur) => { console.warn('Carte en relief indisponible', erreur); return null; });
            this.depart = await depart;
            if (this.ecouteur.signal.aborted) return maquette?.arreter();
            if (this.calme.matches) maquette?.arreter(); // réglage changé pendant le chargement
            else this.maquette = maquette;
        }
        this.depart = await depart;
        if (this.ecouteur.signal.aborted) return;
        if (this.maquette) {
            this.tour = this.maquette.tour;
            this.preparerRelief();
        } else this.preparerFixe(adresses.fixe);
    }

    preparerRelief() {
        this.element.classList.add('carte--relief');
        window.history.scrollRestoration = 'manual';
        this.boussoleImageTarget.src = this.fondValue.adresses.fixe;
        this.observateur = new ResizeObserver(() => this.mesurer());
        this.ficheTargets.slice(0, this.lieux.length).forEach((el) => this.observateur.observe(el));
        for (const el of this.outilsTarget.children) this.observateur.observe(el); // joueurs et parties arrivent plus tard, et prennent de la place
        this.montrer(this.depart);
        this.mesurer();
        window.scrollTo({ top: this.depart * this.pas, behavior: 'instant' });
        this.maquette.partirDe(this.depart);
        this.couvrir(Boolean(this.element.dataset.ouverte));
    }

    preparerFixe(image) {
        this.element.classList.add('carte--fixe');
        for (const el of this.nomTargets) el.tabIndex = -1; // titres non visibles ici : au clavier, les points de la carte
        this.fixe = this.carteFixe(this.fixeTarget, image, (rang) => this.allerA(rang));
        this.montrer(this.depart);
        this.annoncer();
    }

    carteFixe(boite, image, choisir) {
        const fixe = creerCarteFixe(boite, { tour: this.tour, carte: this.fondValue.carte, image, noms: this.lieux.map(({ nom }) => nom), choisir });
        this.lieux.forEach((lieu, rang) => this.decrireSur(fixe, lieu, rang));
        return fixe;
    }

    /** Appareil trop lent, ou 3D perdue en route : la carte fixe prend le relais, sur le même lieu. */
    passerEnFixe() {
        rangement((onglet) => onglet.setItem(CLE_LENT, '1'));
        this.redessiner(true);
    }

    redessiner(fixe = false) {
        if (!this.maquette && !this.fixe) return; // première image pas encore là : elle suivra le réglage
        this.depart = Math.max(0, this.courant);
        this.ranger();
        this.courant = -1;
        if (fixe || this.calme.matches) this.preparerFixe(this.fondValue.adresses.fixe);
        else this.remplacerToile().then(() => this.dessiner());
    }

    /** Une toile dont le dessin a été rendu ne sert plus : on en met une neuve. */
    async remplacerToile() {
        const neuve = this.toileTarget.cloneNode();
        this.toileTarget.replaceWith(neuve);
        neuve.addEventListener('click', (event) => this.toucherLaCarte(event), { signal: this.ecouteur.signal });
    }

    ranger() {
        this.observateur?.disconnect();
        this.maquette?.arreter();
        this.fixe?.arreter();
        this.maquette = this.fixe = null;
        this.element.classList.remove('carte--relief', 'carte--fixe', 'carte--loin', 'carte--parti');
        for (const el of [this.espaceTarget, this.voileTarget, ...this.nomTargets]) el.removeAttribute('style');
        for (const el of this.nomTargets) el.removeAttribute('tabindex');
        window.history.scrollRestoration = 'auto';
    }

    /** `#rrggbb`, `rgb(…)` ou un nom de couleur du thème, en trois nombres de 0 à 1. */
    enRouge(couleur) {
        const pinceau = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
        pinceau.fillStyle = couleur;
        pinceau.fillRect(0, 0, 1, 1);
        return [...pinceau.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x / 255);
    }

    // ---------------------------------------------------------------- Carte en relief

    cible() {
        return this.pas ? borner(window.scrollY / this.pas, 0, this.tour.fin) : this.depart;
    }

    /** Place libre de l'écran, entre l'en-tête et la fiche ; fiche à gauche sur un écran large. Lue seulement quand la page change. */
    mesurer() {
        if (!this.maquette) return;
        const v = this.taillePage ? this.cible() : this.depart;
        const [largeur, visible] = this.taillePage = [window.innerWidth, window.innerHeight];
        // Au doigt, un cran par lieu (portail-carte.css) : un petit glissement suffit à passer au suivant
        this.pas = Math.round(window.matchMedia('(pointer: coarse)').matches ? borner(visible * 0.34, 180, 300) : borner(visible * 0.85, 420, 680));
        const debut = this.espaceTarget.getBoundingClientRect().top + window.scrollY;
        this.espaceTarget.replaceChildren(...this.lieux.map((_, i) => {
            const cran = Object.assign(document.createElement('i'), { className: 'carte-cran' });
            cran.style.top = `${i * this.pas - debut}px`;
            return cran;
        }));
        this.espaceTarget.style.height = `${Math.round(this.tour.fin * this.pas + visible)}px`;
        if (Math.abs(window.scrollY - v * this.pas) > 1 && window.scrollY <= this.tour.fin * this.pas) window.scrollTo({ top: v * this.pas, behavior: 'instant' });
        const fiches = this.ficheTargets.slice(0, this.lieux.length), cadre = fiches[0].getBoundingClientRect(), debout = largeur < 700;
        this.hauteurs = fiches.map((el) => el.offsetHeight);
        this.gauche = cadre.right;
        const haut = this.outilsTarget.getBoundingClientRect();
        this.reserves = [{ x: 0, y: 0, l: largeur, h: haut.top }, ...[...this.outilsTarget.children].filter((el) => !el.hidden && el.offsetWidth).map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.left, y: r.top, l: r.width, h: r.height }))];
        this.tailles = this.nomTargets.slice(0, this.lieux.length).map((el) => {
            const grand = el.classList.contains('carte-nom--grand');
            const [petit, large] = [false, true].map((oui) => { el.classList.toggle('carte-nom--grand', oui); return [el.offsetWidth, el.offsetHeight]; });
            el.classList.toggle('carte-nom--grand', grand);
            return { petit, large };
        });
        const libre = (a) => {
            const i = Math.floor(a), f = melanger(this.hauteurs[i], this.hauteurs[Math.min(i + 1, this.tour.fin)], lisser(a - i, 0.3, 0.7));
            const y = haut.top + 24;
            return debout ? { x: 0, y, l: largeur, h: Math.max(160, visible - y - f - 24) } : { x: this.gauche, y: haut.top - 10, l: largeur - this.gauche, h: visible - haut.top - 6 };
        };
        this.maquette.cadrer({ largeur, hauteur: Math.max(this.toileTarget.clientHeight, 1), libre });
    }

    defiler() {
        this.maquette?.demander();
        // Le pied de page arrive au bout : la fiche lui laisse la place
        const pied = document.querySelector('.portail-pied')?.getBoundingClientRect().top ?? window.innerHeight;
        this.element.style.setProperty('--carte-suite', `${Math.round(Math.max(0, window.innerHeight - pied))}px`);
    }

    /** Après chaque image : noms, fiche et petite carte suivent la caméra. */
    suivre({ camera, v, proche, vers, ecart, vole, sens, plongee }) {
        const loin = ecart > 0.36 || sens > 0;
        this.poserLesNoms(loin || vole || sens || vers !== proche ? -1 : proche, sens > 0);
        this.montrer(vers); // en route vers un lieu touché, déjà sa fiche : « Partir » n'ouvre jamais celui qu'on traverse
        this.element.classList.toggle('carte--loin', loin);
        this.element.classList.toggle('carte--parti', v > 0.15 || sens > 0 || !this.tour.fin);
        this.voileTarget.style.opacity = lisser(plongee, 0.8, 1).toFixed(3);
        const { carte } = this.fondValue, { fixe } = carte;
        const x = (camera.x * 100 + carte.cote / 2 + carte.x0 - fixe.x0) / fixe.cote, y = (fixe.y1 - carte.y1 + camera.z * 100 + carte.cote / 2) / fixe.cote;
        this.boussoleConeTarget.setAttribute('transform', `translate(50 50) rotate(${(camera.cap * 180 / Math.PI).toFixed(1)})`);
        this.boussoleImageTarget.style.transform = `translate(${((0.5 - x) * 100 * LOUPE).toFixed(2)}%, ${((0.5 - y) * 100 * LOUPE).toFixed(2)}%) scale(${LOUPE})`;
        clearTimeout(this.pause);
    }

    auRepos() {
        clearTimeout(this.pause);
        this.pause = setTimeout(() => this.annoncer(), 350);
    }

    /** Un seul nom en grand, celui du lieu choisi, toujours lisible ; les autres ne se chevauchent jamais. */
    poserLesNoms(grand, aucun) {
        const [largeur, visible] = this.taillePage, ecran = { l: largeur, h: visible }, rang = Math.max(0, this.courant);
        const fiche = largeur < 700 ? { x: 0, y: visible - this.hauteurs[rang] - 20, l: largeur, h: this.hauteurs[rang] + 20 } : { x: 0, y: visible - this.hauteurs[rang] - 40, l: this.gauche, h: this.hauteurs[rang] + 40 };
        const fixes = [...this.reserves, fiche];
        const reperes = aucun ? [] : this.maquette.reperes(visible);
        const genes = reperes.map(({ i, x, y, r, haut }) => ({ i, x: x - r * 0.9, y: y - haut, l: r * 1.8, h: haut + r * 0.4 }));
        const noms = reperes.map((repere) => {
            const ici = repere.i === grand, [l, h] = this.tailles[repere.i][ici ? 'large' : 'petit'];
            return { ...repere, l, h, x: ici ? borner(repere.x, l / 2 + 8, largeur - l / 2 - 8) : repere.x, avant: ici ? undefined : this.places.get(repere.i)?.place, loin: ici ? -1 : repere.loin };
        }).sort((a, b) => a.loin - b.loin);
        let ou = ranger(noms, [...fixes, ...genes], ecran);
        if (noms[0]?.i === grand && !ou.has(grand)) { // sans place : seuls les bords de l'écran et les boutons comptent
            const seul = ranger([noms[0]], fixes, ecran).get(grand);
            if (seul) ou = new Map([...ranger(noms.slice(1), [...fixes, ...genes, { ...seul, l: noms[0].l, h: noms[0].h }], ecran), [grand, seul]]);
        }
        this.places = ou;
        this.lieux.forEach((_, i) => {
            const el = this.nomTargets[i], place = ou.get(i);
            el.classList.toggle('carte-nom--vu', Boolean(place));
            el.classList.toggle('carte-nom--grand', i === grand);
            if (place) el.style.transform = `translate(${place.x.toFixed(1)}px, ${place.y.toFixed(1)}px)`;
        });
    }

    // ---------------------------------------------------------------- Lieu choisi

    montrer(rang) {
        if (rang === this.courant || !this.lieux[rang]) return;
        this.courant = rang;
        this.sceneTargets.forEach((el, i) => {
            el.classList.toggle('carte-lieu--ici', i === rang);
            const nom = this.nomTargets[i];
            if (i === rang) nom.setAttribute('aria-current', 'true'); else nom.removeAttribute('aria-current');
        });
        this.fixe?.designer(rang);
        this.grandeCarte?.designer(rang);
        this.rappelTargets.forEach((el) => { if (el.dataset.lieu === this.lieux[rang].id) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
        // Parti ailleurs : les gains de la partie dont on revient ont été vus
        if (this.gagne !== undefined && this.gagne !== rang) this.rangerGains();
    }

    allerA(rang) {
        if (!this.maquette) {
            this.montrer(rang);
            this.fixe?.approcher(rang);
            return this.annoncer();
        }
        if (Math.abs(this.cible() - rang) < 0.02) return;
        this.maquette.parcourir(rang);
        window.scrollTo({ top: rang * this.pas, behavior: 'instant' });
    }

    /** Le lieu choisi, dit au lecteur d'écran une fois arrivé, et gardé dans l'historique. */
    annoncer() {
        const lieu = this.lieux[this.courant];
        if (!lieu) return;
        const texte = [intitule(lieu.nom, this.courant, this.ouverts, lieu.texte ?? ''), lieu.phrase].filter(Boolean).join('. ');
        if (this.annonceTarget.textContent !== texte && !this.gainsAnnonces) this.annonceTarget.textContent = texte;
        this.gainsAnnonces = false;
        this.noterPlace();
    }

    /** Nom touché, sur la carte. */
    choisir(event) {
        event.preventDefault();
        this.allerA(this.nomTargets.indexOf(event.currentTarget));
    }

    /** Nom atteint au clavier : on va devant son lieu. */
    approcher({ currentTarget }) {
        const rang = this.nomTargets.indexOf(currentTarget);
        if (this.maquette && currentTarget.matches(':focus-visible') && rang !== this.courant) this.allerA(rang);
    }

    toucherLaCarte({ clientX, clientY }) {
        if (!this.maquette || this.maquette.sens > 0) return;
        const distances = this.maquette.reperes(window.innerHeight).map(({ i, x, y, haut }) => ({ i, d: Math.hypot(x - clientX, y - haut / 2 - clientY) })).sort((a, b) => a.d - b.d);
        if (distances[0]?.d < PORTEE) this.allerA(distances[0].i);
    }

    auClavier(event) {
        if (document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || (!this.maquette && !this.fixe)) return;
        if (event.key === 'Escape') return this.maquette?.remonter();
        const pas = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!pas || this.maquette?.sens > 0) return;
        event.preventDefault();
        this.allerA(borner(this.courant + pas, 0, this.lieux.length - 1));
    }

    // ---------------------------------------------------------------- Vers un jeu, et retour (voir portail--presentation)

    /** « Partir » : la caméra plonge vers le lieu, puis la présentation s'ouvre. */
    async partir(event) {
        if (!this.maquette || event.ctrlKey || event.metaKey || event.shiftKey || this.rangDe(event.currentTarget.dataset.etapeId) < 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (this.maquette.sens > 0) return;
        const lien = event.currentTarget;
        this.montrer(this.rangDe(lien.dataset.etapeId));
        this.noterPlace(); // sans attendre le repos : sinon, à la fermeture, on reviendrait au lieu d'avant
        document.documentElement.style.overflow = 'hidden'; // le défilement ne change plus de lieu
        const arrivee = await this.maquette.plonger();
        document.documentElement.style.overflow = '';
        // Carte fixe prise en route (appareil trop lent, 3D perdue) : le jeu demandé s'ouvre quand même
        if (arrivee || (this.fixe && !this.ecouteur.signal.aborted)) this.application.getControllerForElementAndIdentifier(this.element, 'portail--presentation').presenter(lien);
    }

    /** La plongée remplace l'anneau qui s'ouvre et se referme. */
    get sansAnneau() {
        return Boolean(this.maquette);
    }

    couvrir(couverte) {
        if (!this.maquette) return;
        if (couverte) {
            this.auFond = this.rangDe(this.element.dataset.ouverte) >= 0; // sinon, un parcours sans place : rien d'où remonter
            return this.maquette.cacher(true);
        }
        if (!this.maquette.cachee) return;
        this.element.classList.remove('carte--loin');
        this.maquette.cacher(false);
        this.maquette.remonter(this.auFond);
    }

    /** Anneau de la présentation, sur la carte fixe : il part du lieu du jeu. */
    cercleDe(id) {
        const point = this.fixeTarget.querySelectorAll('.carte-point')[this.rangDe(id)]?.getBoundingClientRect();
        return point ? { x: point.left + point.width / 2, y: point.top + point.height / 2, rayon: point.width / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2, rayon: 8 };
    }

    /** Va devant un jeu, sans l'ouvrir (aperçu de l'admin). */
    montrerJeu(id) {
        const rang = this.rangDe(id);
        if (rang >= 0) this.allerA(rang);
    }

    // ---------------------------------------------------------------- « Liste » et petite carte

    ouvrirListe() {
        super.ouvrirListe();
        const ici = this.rappelTargets.find((el) => el.getAttribute('aria-current'));
        ici?.focus();
        ici?.scrollIntoView({ block: 'center' });
    }

    choisirDansLaListe(event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        this.fermerListe();
        const { lieu, jeu } = event.currentTarget.dataset;
        if (jeu) return document.getElementById(`jeu-${jeu}`).click(); // parcours sans place sur la carte
        this.arriver(this.lieux.findIndex(({ id }) => id === lieu));
    }

    ouvrirCarte() {
        this.grandeCarteTarget.showModal();
        this.grandeCarte ??= this.carteFixe(this.grandeCarteBoiteTarget, this.fondValue.adresses.fixe, (rang) => { this.fermerCarte(); this.arriver(rang); });
        this.grandeCarte.designer(this.courant);
    }

    fermerCarte() {
        this.grandeCarteTarget.close();
    }

    /** Lieu choisi dans une fenêtre : le clavier est déjà sur son bouton. */
    arriver(rang) {
        this.allerA(rang);
        this.montrer(rang);
        (this.lieux[rang].el.querySelector('.carte-jeu--conseille, .carte-jeu') ?? this.nomTargets[rang]).focus({ preventScroll: true });
    }

    // ---------------------------------------------------------------- Joueur

    async afficherProgression() {
        this.montrerEtats(null);
        const progression = await this.lireProgression();
        if (!progression || this.ecouteur.signal.aborted) return progression;
        this.montrerEtats(progression);
        this.texteProgressionTargets.forEach((el) => { el.textContent = progressionExposition(JSON.parse(el.dataset.etapes), progression).texte; });
        this.montrerGains(progression.gains);
        return progression;
    }

    /** État de chaque jeu et de chaque lieu : sur la carte, dans sa fiche et dans la liste, avec les mots du chemin. */
    montrerEtats(progression) {
        this.jeuTargets.forEach((el) => {
            const jeu = this.index[el.dataset.etapeId], etat = etatJeu(el.dataset.etapeId, jeu, progression);
            el.dataset.etat = etat;
            this.actionTargets.find((cible) => el.contains(cible)).textContent = ['verrou', 'apres'].includes(etat) ? texteJeu(etat, jeuAttendu(jeu, progression)).texte : actionDuJeu(etat, estInterrompu(el.dataset.etapeId, progression));
        });
        this.sceneTargets.forEach((el, rang) => {
            const jeux = this.jeuTargets.filter((jeu) => el.contains(jeu)), etats = jeux.map(({ dataset }) => dataset.etat);
            const conseille = jeuConseille(etats, jeux.findIndex(({ dataset }) => dataset.etat !== 'verrou' && estInterrompu(dataset.etapeId, progression))), etat = etatDuLieu(etats), texte = texteDuLieu(etats);
            jeux.forEach((jeu, i) => jeu.classList.toggle('carte-jeu--conseille', i === conseille));
            if (jeux.length === 1 && conseille < 0) this.actionTargets.find((cible) => jeux[0].contains(cible)).textContent = actionDuJeu('verrou');
            const champ = this.etatTargets.find((cible) => el.contains(cible));
            champ.textContent = texte;
            champ.dataset.etat = etat;
            const lieu = this.lieux[rang];
            if (!lieu) return;
            Object.assign(lieu, { etat, texte, ouvert: etat !== 'bientot' });
            this.nomTargets[rang].dataset.etat = etat;
            this.nomTargets[rang].setAttribute('aria-label', intitule(lieu.nom, rang, this.ouverts, texte));
            const rappel = this.rappelTargets.find((cible) => cible.dataset.lieu === lieu.id)?.querySelector('[data-champ="etat"]');
            if (rappel) Object.assign(rappel, { textContent: texte }).dataset.etat = etat;
            for (const fixe of [this.fixe, this.grandeCarte]) if (fixe) this.decrireSur(fixe, lieu, rang);
        });
        this.mesurer();
    }

    decrireSur(fixe, { nom, etat, texte }, rang) {
        fixe.decrire(rang, etat, intitule(nom, rang, this.ouverts, texte));
    }

    /** Gains de la partie dont on revient : dans la fiche de son lieu. */
    montrerGains(gains) {
        const textes = texteGains(gains), rang = this.rangDe(this.retour?.etape);
        if (!textes || rang < 0) return;
        for (const el of this.gainsTarget.querySelectorAll('[data-gain]')) {
            el.textContent = textes[el.dataset.gain];
            el.hidden = !el.textContent;
        }
        this.gainsTarget.querySelector('a').hidden = !gains.medailles.length;
        this.ficheTargets[rang].prepend(this.gainsTarget);
        this.gainsTarget.hidden = false;
        this.annonceTarget.textContent = textes.annonce;
        this.gainsAnnonces = true;
        this.gagne = rang;
    }

    rangerGains() {
        this.gagne = undefined;
        this.gainsTarget.hidden = true;
    }
}
