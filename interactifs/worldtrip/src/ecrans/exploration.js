/*
 * Écran d'exploration : la scène 3D en plein écran (les coins Navinum flottent en haut), avec par-dessus, en HTML, un
 * affichage « arcade » en éléments séparés (#513) : le titre de la destination en grand à l'arrivée seulement (4 s, puis
 * dans le Menu), la capsule des compteurs (objets, XP, monuments), la mission en cours sur une ligne dépliable, les
 * pastilles de l'équipe, les boutons « Lou », « Autour de moi », « Carnet », ceux de la voix à plusieurs et « Menu » (icônes seules sur téléphone) ;
 * le bouton d'action quand un point d'intérêt est à portée, les repères des points d'intérêt, la barre de progression
 * du voyage (bord bas), le bouton « Touches » qui replie le rappel des touches
 * (ordinateur) et le joystick commun (tactile, en bas à droite, composant nv-joystick du thème ; hors de la scène pour
 * que son toucher ne tourne pas la caméra). Placement par format : styles.css. Le canvas est une image décrite ; les
 * repères, purement visuels, sont cachés aux lecteurs d'écran (« Autour de moi » et les annonces en tiennent lieu).
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { etatLocal } from '../etat.js';
import { barreTraversee, rappelPendantTraversee } from '../logique/ferry.js';
import { echelleRepere } from '../logique/proximite.js';
import { decalageEtiquette, descenteEtiquette, placeLibre, texteDemiTour, texteRepere } from '../logique/vue.js';
import { dureeCss, gainsDuScore } from '../logique/score.js';
import { carteAvis } from './avis.js';
import { boutonCompagnon, bulleCompagnon } from './compagnon.js';
import { bulleConseil } from './conseil.js';
import { blocConsignes } from './consignes.js';
import { bulleDirection } from './direction.js';

/** Durée d'affichage du titre de la destination à l'arrivée (#513, variante B). */
export const DUREE_TITRE = 4000;

/**
 * Construit l'écran de `destination` (src/logique/voyage.js : son titre ; le texte de sa scène, plan.json, est le nom
 * accessible du canvas). `actions` : { autour(), carnet(), menu(), interagir(), compagnon(), carte(), zoomer(sens) (boutons + / −, #517), compris(moment), couper(moment) (bulle de conseil, #582), sons() (couper ou remettre les sons, #676),
 * objectif() et avis(avis) (ligne d'objectif et carte d'avis touchées, #685) }. `compagnon` (#484) : { nom }
 * du compagnon de voyage, ou null (absent : ni bouton ni bulle). `mini` (#492) : mini-carte d'une grande scène
 * (src/ecrans/carte.js, miniCarte()), ou null. `touchesOuvertes` (#513) : rappel des touches déplié (premier lancement) ; `sons` : sons du jeu activés.
 * Rend { racine, canvas, zone, joystick, ips, voix, arrivee(), compteurs(c), action(point, texte), reperes(liste),
 * progression(p), mission(bandeau), equipe(membres), consignes(lignes), parole(etat), noms(liste), bulle, guide(texte), ferme(texte),
 * chargementQuartier(etat), plaques(liste) }.
 */
export function ecranExploration(actions, destination, compagnon = null, mini = null, { touchesOuvertes = false, sons = true } = {}) {
    const titre = destination.titre || etatLocal.nom;
    const canvas = el('canvas', { class: 'wt-canvas', role: 'img', 'aria-label': destination.scene.texte });
    const joystick = el('div', { class: 'nv-joystick wt-joystick', 'aria-hidden': 'true' }, el('span', { class: 'nv-joystick__bouton' }));
    const calque = el('div', { class: 'wt-reperes', 'aria-hidden': 'true' });
    // Cible de la mission dans le dos du joueur (#673) : « demi-tour · 35 m », sous la mission en cours (rien ne la couvre)
    const demiTour = el('p', { class: 'wt-guide wt-demi-tour', 'aria-hidden': 'true', hidden: true });
    const ips = etatLocal.afficherIps ? el('p', { class: 'wt-ips', 'aria-hidden': 'true' }, '…') : null;
    // Rappel des touches (ordinateur, #513) : replié dans un bouton « Touches », déplié au premier lancement
    // (`touchesOuvertes`) ; caché sur écran tactile (styles.css)
    const listeTouches = el('p', { class: 'wt-touches__liste nv-petit', id: 'wt-touches-liste', hidden: !touchesOuvertes },
        'ZQSD : se déplacer · Maj : courir · souris : caméra · molette, + − : zoom · E : interagir · J : carnet · Tab : autour de moi'
        + `${compagnon ? ` · C : ${compagnon.nom}` : ''}${mini ? ' · M : carte' : ''} · Échap : menu`);
    const boutonTouches = el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-touches__bouton', 'aria-expanded': String(touchesOuvertes),
        'aria-controls': 'wt-touches-liste', onpointerdown: (e) => e.preventDefault(), onclick: () => {
            rappel.replie = false; // le choix du joueur l'emporte sur le repli de la traversée
            montrerTouches(listeTouches.hidden);
        },
    }, icone('touches'), 'Touches');
    const touches = el('div', { class: 'wt-touches' }, boutonTouches, listeTouches);
    const montrerTouches = (ouvert) => {
        listeTouches.hidden = !ouvert;
        boutonTouches.setAttribute('aria-expanded', String(ouvert));
    };
    /** Rappel replié le temps d'une traversée (src/logique/ferry.js, rappelPendantTraversee()). */
    let rappel = { ouvert: touchesOuvertes, replie: false, enCours: false };
    // Capsule des compteurs (#513) : icône + nombre, façon arcade ; le texte lu (« Objets : 3 sur 6 ») est caché à l'œil
    const compteur = (cle, nom) => {
        const nombre = el('span', { class: 'wt-score__nombre' });
        const total = el('span', { class: 'wt-score__total', 'aria-hidden': 'true' });
        const lu = el('span', { class: 'sr-only' });
        const gain = el('span', { class: 'wt-score__gain', 'aria-hidden': 'true' });
        const noeud = el('li', { class: `wt-score__compteur wt-score__compteur--${cle}` }, icone(cle), el('span', { class: 'sr-only' }, `${nom} : `), nombre, total, lu, gain);
        return { noeud, nombre, total, lu, gain, minuterie: null };
    };
    const score = { objets: compteur('objets', 'Objets'), xp: compteur('xp', 'XP'), monuments: compteur('monuments', 'Monuments') };
    const capsule = el('ul', { class: 'wt-score', 'aria-label': 'Score' }, score.objets.noeud, score.xp.noeud, score.monuments.noeud);
    // Gains du score lus par les lecteurs d'écran (« +1 objet : 3 sur 6 ») : zone polie à part, pour ne pas couper
    // les annonces du jeu (#annonce) qui disent la même action
    const annonceScore = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    let dernierScore = null;
    // Progression du voyage (#513) : un segment par mission au bord bas, étiquette « 1/4 » (+ « missions · voyage 40 % »
    // sur ordinateur) ; cachée sans mission. Visuelle et lue (role="img" + aria-label)
    const segments = el('div', { class: 'wt-progression__segments' });
    const etiquetteProgression = el('span', { class: 'wt-progression__nombre' });
    const detailProgression = el('span', { class: 'wt-progression__detail' });
    const progression = el('div', { class: 'wt-progression', role: 'img', hidden: true },
        el('p', { class: 'wt-progression__etiquette', 'aria-hidden': 'true' }, icone('drapeau'), etiquetteProgression, detailProgression),
        segments);
    // Titre de la destination (#513, variante B) : en grand à l'arrivée (arrivee()), puis caché à l'œil seulement : il
    // reste le titre de la page pour les lecteurs d'écran, et le Menu le rappelle
    const carteTitre = el('h1', { class: 'wt-titre wt-titre--cache' }, el('span', { class: 'wt-titre__texte' }, titre));
    let minuterieTitre = null;
    // Zoom de la caméra (#517) : pour qui ne pince pas ; boutons discrets à droite, à mi-hauteur (hors du joystick,
    // des boutons du HUD et de la mini-carte). Pas de focus au clic : les raccourcis de la scène restent actifs.
    const boutonZoom = (texte, nom, sens, touche) => el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-zooms__bouton', 'aria-label': nom, title: nom, 'aria-keyshortcuts': touche,
        onpointerdown: (e) => e.preventDefault(), onclick: () => actions.zoomer?.(sens),
    }, texte);
    const zooms = el('div', { class: 'wt-zooms', role: 'group', 'aria-label': 'Zoom de la caméra' },
        boutonZoom('+', 'Rapprocher la caméra (+)', -1, '+'), boutonZoom('−', 'Éloigner la caméra (−)', 1, '-'));
    // Boutons du jeu : icône + libellé ; sur téléphone, l'icône seule (le libellé reste le nom accessible, styles.css)
    const bouton = (nom, texte, onclick, raccourci) => el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton', onclick, 'aria-keyshortcuts': raccourci, title: texte,
    }, icone(nom), el('span', { class: 'wt-hud__libelle' }, texte));
    const boutonAutour = bouton('autour', 'Autour de moi', actions.autour, 'Tab');
    const boutonCarnet = bouton('carnet', 'Carnet', actions.carnet, 'J');
    // Page de monument pas encore ouverte (#685) : pastille sur le carnet, lue avec son nom
    const nouveau = el('span', { class: 'wt-hud__nouveau', hidden: true }, el('span', { class: 'sr-only' }, ' : nouvelle page'));
    boutonCarnet.append(nouveau);
    // Objectif quand aucune mission n'est en cours (#685) : « Il te reste 1 monument à découvrir : … »
    const texteObjectif = el('span', { class: 'wt-objectif__texte' });
    const objectif = el('button', {
        type: 'button', class: 'wt-objectif', hidden: true, onpointerdown: (e) => e.preventDefault(), onclick: () => actions.objectif?.(),
    }, icone('monuments'), texteObjectif);
    const avis = carteAvis({ surOuvrir: (a) => actions.avis?.(a) });
    // Sons du jeu (#676) : même réglage que la case du menu, à portée de main
    const etatSons = el('span', { class: 'sr-only' });
    const boutonSons = el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-sons', onpointerdown: (e) => e.preventDefault(), onclick: () => actions.sons?.(),
    }, icone('son', 'wt-sons__icone'), icone('sonCoupe', 'wt-sons__icone-coupes'), el('span', { class: 'wt-hud__libelle' }, 'Sons du jeu'), etatSons);
    const boutonAction = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal wt-action', hidden: true, onclick: actions.interagir,
        'aria-keyshortcuts': 'E',
    });
    // Mission en cours (#392) : une ligne « ! Titre 2/3 · consigne… » (#513), qui déplie au toucher ou au clic le
    // détail (titre, « Étape 2/3 », barre par étape, consigne entière)
    const ligneTitre = el('strong', { class: 'wt-mission__nom' });
    const ligneEtape = el('span', { class: 'wt-mission__etape' });
    const ligneConsigne = el('span', { class: 'wt-mission__resume' });
    const pastille = el('button', {
        type: 'button', class: 'wt-mission__pastille', 'aria-expanded': 'false', 'aria-controls': 'wt-mission-detail', onclick: () => {
            const ouvert = !bandeau.classList.contains('wt-mission--ouvert');
            bandeau.classList.toggle('wt-mission--ouvert', ouvert);
            pastille.setAttribute('aria-expanded', String(ouvert));
        },
    });
    pastille.append(el('span', { class: 'wt-mission__signe', 'aria-hidden': 'true' }, '!'),
        el('span', { class: 'wt-mission__ligne' }, ligneTitre, ligneEtape, ligneConsigne), icone('chevron', 'wt-mission__chevron'));
    const detail = el('div', { class: 'wt-mission__detail', id: 'wt-mission-detail' });
    const bandeau = el('section', { class: 'wt-mission', 'aria-label': 'Mission en cours', hidden: true }, pastille, detail);
    // Équipe du voyage à plusieurs (#406) : une pastille par joueur (avatar ou initiale à sa couleur, #513) ; nom et
    // statut lus par les lecteurs d'écran et dans l'infobulle. Cachée en jouant seul.
    const listeEquipe = el('ul', { class: 'wt-equipe__liste' });
    const equipe = el('section', { class: 'wt-equipe', 'aria-label': 'Équipe', hidden: true }, listeEquipe);
    // Consignes d'équipe (#406, partie 2) : mission proposée (« Lancer » du leader), « 2/3 prêts » pour partir. Le compte
    // à rebours change chaque seconde : pas de zone lue ici (les annonces du jeu en tiennent lieu)
    const consignesEquipe = blocConsignes({ quitter: () => zone.focus({ preventScroll: true }) });
    const consignes = consignesEquipe.noeud;
    // Messages vocaux (#406, api.voix) : « Parler » se maintient ; couper le son des autres ; « Écouter » si le
    // navigateur a bloqué la lecture. Rangés avec les boutons du HUD (#528 : ils flottaient au milieu de l'écran),
    // icône + libellé (icône seule sur téléphone ; bulle barrée quand les voix sont coupées, styles.css) ; « Léa parle… » avec les infos. Cachés quand la voix n'est pas
    // disponible (seul, mode borne, désactivée)
    const boutonVoix = (nom, texte, attributs = {}) => {
        const libelle = el('span', { class: 'wt-hud__libelle' }, texte);
        const icones = nom === 'son' ? [icone('voix', 'wt-voix__icone-son'), icone('voixCoupee', 'wt-voix__icone-coupe')] : [icone(nom)];
        const noeud = el('button', { type: 'button', class: `nv-bouton wt-hud__bouton wt-voix__${nom}`, hidden: true, title: texte, ...attributs }, ...icones, libelle);
        return { noeud, libelle };
    };
    const vParler = boutonVoix('parler', 'Parler');
    const vSon = boutonVoix('son', 'Couper les voix', { 'aria-pressed': 'false' });
    const vEcouter = boutonVoix('ecouter', 'Écouter');
    const voix = {
        parler: vParler.noeud,
        son: vSon.noeud,
        ecouter: vEcouter.noeud,
        parle: el('p', { class: 'wt-voix__parle nv-petit', hidden: true }),
    };
    // Compagnon de voyage (#484) : bulle au-dessus de lui (dans le calque des repères), pastille « Lou te montre… »
    // pendant « Où aller ? » (visuelle : l'annonce du départ et de l'arrivée en tient lieu)
    const bulle = compagnon ? bulleCompagnon() : null;
    if (bulle) calque.append(bulle.noeud);
    const guide = el('p', { class: 'wt-guide', hidden: true, 'aria-hidden': 'true' });
    // Quartier fermé (#488) : bulle près de sa barrière, « Voir sur la carte » ; chargement d'un quartier au premier
    // passage : panneau au milieu, barre et Mo reçus (pas de zone aria-live : l'appelant annonce le début et la fin)
    const texteFerme = el('p', { class: 'wt-ferme__texte' });
    const carteFerme = el('button', { type: 'button', class: 'nv-bouton wt-ferme__carte', onclick: () => actions.carte?.() }, 'Voir sur la carte');
    const ferme = el('div', { class: 'wt-ferme nv-panneau', hidden: true }, texteFerme, carteFerme);
    const barreQuartier = el('progress', { class: 'wt-chargement__barre', max: '100', value: '0', 'aria-label': 'Chargement du quartier' });
    const texteQuartier = el('p', { class: 'nv-doux wt-quartier__texte' });
    const chargementQuartier = el('div', { class: 'wt-quartier nv-panneau', hidden: true },
        el('p', { class: 'wt-quartier__titre' }, 'Chargement du quartier…'), barreQuartier, texteQuartier);
    // Trajet en véhicule (#492) : une barre fine du départ à l'arrivée (#676) : où l'on va et dans combien de secondes,
    // « Passer », et sur une ligne (#555) « Descendre à <prochain arrêt> », avant celui choisi au départ
    const texteTraversee = el('p', { class: 'wt-traversee__texte' });
    const boutonPasser = el('button', { type: 'button', class: 'nv-bouton wt-traversee__passer', onclick: () => surPasser?.() }, 'Passer');
    const boutonDescendre = el('button', { type: 'button', class: 'nv-bouton wt-traversee__descendre', hidden: true, onclick: () => etatTraversee?.descendre?.action() });
    let surPasser = null;
    let etatTraversee = null;
    const traversee = el('div', { class: 'wt-traversee nv-panneau', hidden: true }, texteTraversee,
        el('div', { class: 'wt-traversee__boutons' }, boutonDescendre, boutonPasser));
    // La scène prend le focus à l'entrée (main.js) : les raccourcis Tab et Entrée y sont ceux du jeu
    const zone = el('div', { class: 'wt-scene', tabindex: '-1' }, canvas, calque);
    let noeudMini = mini?.noeud ?? null;
    // Mission en cours, consignes d'équipe et guide, sous la capsule
    const infos = el('div', { class: 'wt-hud__infos' }, bandeau, objectif, avis.noeud, guide, demiTour, consignes, voix.parle, ips);
    const boutonsHud = el('nav', { class: 'wt-hud__boutons', 'aria-label': 'Exploration' },
        compagnon ? boutonCompagnon(compagnon.nom, actions.compagnon) : null,
        boutonAutour,
        boutonCarnet,
        voix.ecouter, voix.parler, voix.son,
        boutonSons,
        bouton('menu', 'Menu', actions.menu, 'Escape'));
    // Conseils de la première fois (#582) : la bulle de la mission se pose sous sa ligne (la barre, tout en bas, n'a pas de
    // place au-dessus d'elle sur un téléphone), le halo montre la mission et la barre
    const elementsPoses = () => [capsule, bandeau, objectif, avis.noeud, guide, demiTour, ...consignes.children, voix.parle, ...boutonsHud.children, equipe, boutonAction, noeudMini, zooms, joystick, ...document.querySelectorAll('.nv-coins')];
    const direction = bulleDirection({ ancre: boutonAutour, obstacles: elementsPoses });
    const conseil = bulleConseil({
        cibles: {
            personnage: { halos: [boutonAction], ancre: boutonAction, cotes: ['dessus'] },
            mission: { halos: [bandeau, progression], ancre: bandeau, cotes: ['dessous'] },
            objet: { halos: [boutonCarnet], ancre: boutonCarnet, cotes: ['dessous', 'gauche'] },
            monument: { halos: [objectif], ancre: objectif, cotes: ['dessous'] },
        },
        obstacles: elementsPoses,
        actions: { compris: actions.compris, couper: actions.couper, quitter: () => zone.focus({ preventScroll: true }) },
    });
    const racine = el('section', { class: mini ? 'wt-jeu wt-jeu--carte' : 'wt-jeu', 'aria-label': titre },
        conseil.noeud, // avant la scène : Maj + Tab y mène (Tab est un raccourci du jeu)
        zone,
        // Éléments du HUD indépendants (#513), placés chacun par styles.css selon le format (grille .wt-hud)
        el('header', { class: 'wt-hud' },
            carteTitre,
            capsule,
            infos,
            boutonsHud,
            equipe),
        boutonAction,
        ferme,
        chargementQuartier,
        traversee,
        mini?.noeud,
        zooms,
        joystick,
        touches,
        progression,
        direction.noeud,
        annonceScore,
        conseil.annonce,
        direction.annonce);

    /**
     * Trajet en véhicule (#492) : { texte, passer(), bouton, nom, role } ; null : cachée. `bouton` : « Partir », « Passer »
     * (défaut) ou « Monter à bord », `nom` : son nom lu s'il en dit plus ; sans `passer`, pas de bouton (à plusieurs, #527, seul
     * celui qui a lancé le bateau le fait partir ou passe le trajet). `actif` faux (#535) : bouton visible mais désactivé
     * (« Embarquement… » en attendant l'état partagé) ; `role` 'refus' ou 'echec' : bulle en alerte. `descendre` (#555) :
     * { texte, action() }, second bouton pour quitter une ligne au prochain arrêt.
     */
    function afficherTraversee(etat) {
        etatTraversee = etat;
        const { visible, aBord } = barreTraversee(etat);
        traversee.hidden = !visible;
        // À bord, le joystick est caché (main.js, embarquer()) : la barre descend à sa place, en bas (styles.css)
        racine.classList.toggle('wt-jeu--a-bord', aBord);
        // Le rappel des touches déplié recouvrait le panneau sur ordinateur : replié pendant la traversée
        rappel = rappelPendantTraversee({ ...rappel, ouvert: !listeTouches.hidden }, visible);
        if (rappel.ouvert === listeTouches.hidden) montrerTouches(rappel.ouvert);
        surPasser = etat?.passer ?? null;
        boutonPasser.hidden = !surPasser;
        const descendre = etat?.descendre ?? null;
        if (!descendre && document.activeElement === boutonDescendre) (surPasser ? boutonPasser : zone).focus({ preventScroll: true });
        boutonDescendre.hidden = !descendre;
        if (descendre && boutonDescendre.textContent !== descendre.texte) boutonDescendre.textContent = descendre.texte;
        boutonPasser.disabled = etat?.actif === false;
        traversee.classList.toggle('wt-traversee--alerte', etat?.role === 'refus' || etat?.role === 'echec');
        const libelle = etat?.bouton ?? 'Passer';
        if (boutonPasser.textContent !== libelle) boutonPasser.textContent = libelle;
        const nom = etat?.nom ?? libelle;
        if (boutonPasser.getAttribute('aria-label') !== nom) boutonPasser.setAttribute('aria-label', nom);
        if (etat && texteTraversee.textContent !== etat.texte) texteTraversee.textContent = etat.texte;
    }

    /** Bouton des sons du jeu (#676) : son icône et son nom disent l'état (« Sons du jeu : coupés »). */
    function afficherSons(actifs) {
        boutonSons.classList.toggle('wt-sons--coupes', !actifs);
        etatSons.textContent = actifs ? ' : activés' : ' : coupés';
        boutonSons.title = actifs ? 'Couper les sons du jeu' : 'Remettre les sons du jeu';
    }

    afficherSons(sons);

    /** Repères : un losange par point d'intérêt, réutilisé d'une image à l'autre (aucune création par image). */
    const reperes = new Map();
    const repere = (id) => {
        if (!reperes.has(id)) {
            const etiquette = el('span', { class: 'wt-repere__etiquette', hidden: true });
            const losange = el('span', { class: 'wt-repere__losange' });
            const signe = el('span', { class: 'wt-repere__signe', hidden: true }, '!');
            const noeud = el('div', { class: 'wt-repere' }, losange, signe, etiquette);
            calque.append(noeud);
            reperes.set(id, { noeud, losange, signe, etiquette, texte: '', largeur: 0, hauteur: 0, mission: null, cache: false });
        }
        return reperes.get(id);
    };

    /** Plaques de rue (#492) : un coin de rue par carrefour proche, réutilisé d'une image à l'autre. */
    const plaques = new Map();

    /** Noms au-dessus des autres joueurs : une étiquette par joueur, réutilisée d'une image à l'autre. */
    const noms = new Map();
    const STATUTS = { present: '', parti: ' · parti', revenu: ' · de retour' };

    return {
        racine,
        canvas,
        zone,
        /** Mini-carte du niveau choisi (#574), à la place de celle posée à la création de l'écran. */
        remplacerMini(nouvelle) {
            if (!noeudMini || !nouvelle) return;
            noeudMini.replaceWith(nouvelle.noeud);
            noeudMini = nouvelle.noeud;
        },
        joystick,
        ips,
        voix,
        /** Bulle du compagnon (src/ecrans/compagnon.js), ou null. */
        bulle,
        /** Pastille « Lou te montre Rosa · 9 m » pendant « Où aller ? » ; null : cachée. */
        guide(texte) {
            guide.hidden = !texte;
            if (texte && guide.textContent !== texte) guide.textContent = texte;
        },
        /** Taille du calque des repères (bulle collée au bord quand le compagnon est hors champ). */
        taille() {
            return { largeur: calque.clientWidth, hauteur: calque.clientHeight };
        },
        /**
         * Titre de la destination en grand à l'arrivée (#513), caché à l'œil après DUREE_TITRE (fondu, sauf mouvements
         * réduits : styles.css, .wt-jeu--reduit).
         */
        arrivee() {
            clearTimeout(minuterieTitre);
            carteTitre.classList.remove('wt-titre--cache');
            minuterieTitre = setTimeout(() => carteTitre.classList.add('wt-titre--cache'), DUREE_TITRE);
        },
        /**
         * Capsule des compteurs (#513) : `c` = { objets: { faites, total }, xp, monuments: { faites, total } }.
         * Un compteur sans total (destination sans objet, voyage sans monument) est caché.
         */
        compteurs(c) {
            const poser = (s, valeur, total) => {
                s.noeud.hidden = total === 0;
                s.nombre.textContent = String(valeur);
                s.total.textContent = total == null ? '' : `/${total}`;
                s.lu.textContent = total == null ? '' : ` sur ${total}`;
            };
            poser(score.objets, c.objets.faites, c.objets.total);
            poser(score.xp, c.xp, null);
            poser(score.monuments, c.monuments.faites, c.monuments.total);
            // « +1 » qui monte et contour doré pendant --wt-duree-gain (styles.css, seule source, #525 ; contour seul si
            // mouvements réduits)
            const gains = gainsDuScore(dernierScore, c);
            dernierScore = structuredClone(c);
            const duree = gains.length ? dureeCss(getComputedStyle(racine).getPropertyValue('--wt-duree-gain')) : 0;
            for (const g of gains) {
                const s = score[g.cle];
                clearTimeout(s.minuterie);
                s.gain.textContent = `+${g.gain}`;
                s.noeud.classList.remove('wt-score__compteur--gagne');
                void s.noeud.offsetWidth; // relance l'animation d'un gain qui suit le précédent
                s.noeud.classList.add('wt-score__compteur--gagne');
                s.minuterie = setTimeout(() => s.noeud.classList.remove('wt-score__compteur--gagne'), duree);
            }
            if (gains.length) annonceScore.textContent = gains.map((g) => g.texte).join(', ');
        },
        /**
         * Progression du voyage (#513) : `p` = { segments: [{ etat, fraction }], faites, total, pourcent }
         * (logique/missions.js, progressionDuVoyage()) ; total 0 : cachée.
         */
        progression(p) {
            progression.hidden = p.total === 0;
            if (!p.total) return;
            etiquetteProgression.textContent = `${p.faites}/${p.total}`;
            detailProgression.textContent = ` missions · voyage ${p.pourcent} %`;
            progression.setAttribute('aria-label', `Progression du voyage : ${p.faites} mission${p.faites > 1 ? 's' : ''} réussie${p.faites > 1 ? 's' : ''} sur ${p.total}, ${p.pourcent} %`);
            segments.replaceChildren(...p.segments.map((s) => el('span', {
                class: `wt-progression__segment wt-progression__segment--${s.etat}`, style: `--wt-rempli: ${(s.fraction * 100).toFixed(1)}%`,
            })));
        },
        /** Mission en cours : `b` = { titre, etape, total, consigne, faites } (logique/missions.js), ou null (cachée). */
        mission(b) {
            bandeau.hidden = !b;
            if (!b) return;
            ligneTitre.textContent = b.titre;
            ligneEtape.textContent = ` ${b.etape}/${b.total}`;
            ligneConsigne.textContent = ` · ${b.consigne}`;
            detail.replaceChildren(
                el('p', { class: 'wt-mission__titre' }, b.titre, el('span', { class: 'nv-doux' }, ` · Étape ${b.etape}/${b.total}`)),
                el('ol', { class: 'wt-mission__barre', 'aria-label': `${b.faites} étape${b.faites > 1 ? 's' : ''} réussie${b.faites > 1 ? 's' : ''} sur ${b.total}` },
                    Array.from({ length: b.total }, (_, i) => el('li', {
                        class: i < b.faites ? 'wt-mission__pas wt-mission__pas--fait' : i === b.faites ? 'wt-mission__pas wt-mission__pas--courant' : 'wt-mission__pas',
                    }))),
                el('p', { class: 'wt-mission__consigne nv-petit' }, b.consigne));
        },
        /**
         * Liste de l'équipe : `membres` = [{ nom, initiale, couleur, moi, leader, statut, avatar }]
         * (src/logique/equipe.js) ; vide : cachée (voyage seul).
         */
        equipe(membres) {
            equipe.hidden = membres.length === 0;
            const { avatar } = window.NavinumAPI ?? {};
            listeEquipe.replaceChildren(...membres.map((m) => {
                const visage = m.avatar && avatar
                    ? avatar.element(m.avatar, { taille: 28 })
                    : el('span', { class: 'wt-equipe__initiale', 'aria-hidden': 'true' }, m.initiale);
                return el('li', {
                    class: `wt-equipe__membre wt-equipe__membre--${m.statut}`,
                    style: `--wt-couleur: var(--nv-joueur-${m.couleur})`,
                    title: `${m.moi ? `${m.nom} (toi)` : m.nom}${STATUTS[m.statut] ?? ''}`,
                },
                el('span', { class: 'wt-equipe__pastille' }, visage),
                el('span', { class: 'wt-equipe__nom' }, m.moi ? `${m.nom} (toi)` : m.nom,
                    el('span', { class: 'wt-equipe__statut' }, STATUTS[m.statut] ?? '')));
            }));
        },
        /** Consignes d'équipe (src/ecrans/consignes.js) ; aucune ligne : cachées. */
        consignes: consignesEquipe.montrer,
        /** Messages vocaux : état de `api.voix` ({ disponible, micro, parle, lectureBloquee, sonCoupe, restant }). */
        parole(v) {
            const visible = Boolean(v.disponible || v.micro);
            voix.parler.hidden = !visible;
            vParler.libelle.textContent = v.micro ? `Parler · ${Math.ceil((v.restant ?? 0) / 1000)} s` : 'Parler';
            voix.son.hidden = !visible && !v.sonCoupe;
            voix.son.setAttribute('aria-pressed', String(Boolean(v.sonCoupe)));
            vSon.libelle.textContent = v.sonCoupe ? 'Remettre les voix' : 'Couper les voix';
            voix.son.title = vSon.libelle.textContent;
            voix.ecouter.hidden = !v.lectureBloquee || v.sonCoupe;
            voix.parle.hidden = !v.parle;
            voix.parle.textContent = v.parle ? `${v.parle} parle…` : '';
        },
        /**
         * Noms au-dessus des autres joueurs : `liste` = [{ nom, initiale, couleur, ecran: { x, y } | null, estompe }].
         * Visuels seulement (la liste de l'équipe et les annonces en tiennent lieu).
         */
        noms(liste) {
            const vus = new Set();
            for (const j of liste) {
                vus.add(j.nom);
                if (!noms.has(j.nom)) {
                    const noeud = el('div', { class: 'wt-nom', style: `--wt-couleur: var(--nv-joueur-${j.couleur})` },
                        el('span', { class: 'wt-nom__initiale' }, j.initiale), el('span', { class: 'wt-nom__texte' }, j.nom));
                    calque.append(noeud);
                    noms.set(j.nom, noeud);
                }
                const noeud = noms.get(j.nom);
                noeud.hidden = !j.ecran;
                if (!j.ecran) continue;
                noeud.style.transform = `translate(${j.ecran.x.toFixed(1)}px, ${j.ecran.y.toFixed(1)}px)`;
                noeud.classList.toggle('wt-nom--estompe', Boolean(j.estompe));
            }
            for (const [nom, noeud] of noms) {
                if (!vus.has(nom)) { noeud.remove(); noms.delete(nom); }
            }
        },
        /**
         * Plaques de rue des carrefours proches (#492) : `liste` = [{ cle, noms, ecran: { x, y } | null }]. Une plaque
         * émaillée par rue, empilées au coin ; visuelles (le jeu annonce le carrefour le plus proche).
         */
        plaques(liste) {
            const vus = new Set();
            for (const p of liste) {
                vus.add(p.cle);
                if (!plaques.has(p.cle)) {
                    const noeud = el('div', { class: 'wt-plaques' }, p.noms.map((nom) => el('span', { class: 'wt-plaque' }, nom)));
                    calque.append(noeud);
                    plaques.set(p.cle, noeud);
                }
                const noeud = plaques.get(p.cle);
                noeud.hidden = !p.ecran;
                if (p.ecran) noeud.style.transform = `translate(${p.ecran.x.toFixed(1)}px, ${p.ecran.y.toFixed(1)}px)`;
            }
            for (const [cle, noeud] of plaques) {
                if (!vus.has(cle)) { noeud.remove(); plaques.delete(cle); }
            }
        },
        /**
         * Bulle d'un quartier fermé (« Le Panier : s'ouvre après la mission … ») ; null : cachée. `surCarte` faux : sans
         * « Voir sur la carte » (quartier absent du niveau joué, #574 : la carte n'en dit rien).
         */
        ferme(texte, surCarte = true) {
            ferme.hidden = !texte;
            carteFerme.hidden = !surCarte;
            if (texte && texteFerme.textContent !== texte) texteFerme.textContent = texte;
        },
        /** Chargement d'un quartier : { texte, fraction (0 à 1, ou null si la taille est inconnue) } ; null : caché. */
        chargementQuartier(etat) {
            chargementQuartier.hidden = !etat;
            if (!etat) return;
            if (texteQuartier.textContent !== etat.texte) texteQuartier.textContent = etat.texte;
            if (etat.fraction === null) barreQuartier.removeAttribute('value');
            else barreQuartier.value = String(Math.round(etat.fraction * 100));
        },
        /** Ligne d'objectif (#685) ; '' : cachée. */
        objectif(texte) {
            objectif.hidden = !texte;
            if (texte && texteObjectif.textContent !== texte) texteObjectif.textContent = texte;
        },
        /** Carte d'avis (#685), à chaque image : l'avis, ou null (cachée). */
        avis: avis.montrer,
        /** Pastille du carnet (#685) : `n` pages pas encore ouvertes ; le bouton bouge quand il en arrive une. */
        nouvellesPages(n) {
            const arrive = n > (nouveau.pages ?? 0);
            nouveau.pages = n;
            nouveau.hidden = n === 0;
            if (n && !arrive) return;
            boutonCarnet.classList.remove('wt-hud__bouton--nouveau');
            if (!n) return;
            void boutonCarnet.offsetWidth; // relance le mouvement
            boutonCarnet.classList.add('wt-hud__bouton--nouveau');
        },
        /** Bouton des sons du jeu : voir afficherSons() ci-dessus. */
        sons: afficherSons,
        /** Barre du trajet en véhicule : voir afficherTraversee() ci-dessus. */
        traversee: afficherTraversee,
        /** Bulle de conseil (#582) : { cle, moment, contenu() } (nœuds du texte), à chaque image ; null : cachée. */
        conseil: conseil.montrer,
        /** Bulle de direction (#675), à chaque image : 'gauche', 'droite', 'demi-tour', ou null (cachée). */
        direction: direction.montrer,
        /** Bouton « Passer » (le focus y va au départ du véhicule). */
        boutonPasser,
        /** Bouton d'action : « Parler · Rosa » quand un point est à portée, caché sinon. */
        action(texte) {
            boutonAction.hidden = !texte;
            if (texte && boutonAction.textContent !== texte) boutonAction.textContent = texte;
        },
        /**
         * Place les repères : `liste` = [{ id, ecran: { x, y } | null, distance, libelle, aPortee, mission, cache, nomme }]. L'étiquette
         * « nom · distance » n'apparaît qu'à portée ; un point absent de la liste (objet ramassé) perd son repère.
         * `mission` (#392) : 'offre' (« ! » : ce personnage confie une mission) ou 'cible' (lieu de l'étape en cours,
         * étiquette et distance toujours visibles), en corail ; 'monument' (#685 : à découvrir, étiquette de même), en turquoise ; null sinon.
         * `cache` : un bâtiment le cache, losange en contour ; `nomme` : c'est le plus proche, « Derrière le bâtiment · 35 m »
         * (texteRepere()). `aBord` : pas de « demi-tour » pendant un trajet (le joueur ne se dirige pas).
         */
        reperes(liste, { aBord = false } = {}) {
            const vus = new Set();
            const ecran = calque.clientWidth;
            // Bas du HUD du haut : une étiquette lointaine, à l'horizon, passerait dessous
            const hud = Math.max(...[capsule, pastille, objectif, avis.noeud, guide, demiTour].map((n) => n.getBoundingClientRect().bottom)) - calque.getBoundingClientRect().top;
            // Boutons des bords : une étiquette passerait dessous (#685)
            const cadre = calque.getBoundingClientRect();
            const bords = [boutonsHud, zooms, noeudMini].filter(Boolean).map((n) => n.getBoundingClientRect())
                .map((b) => ({ gauche: b.left - cadre.left, haut: b.top - cadre.top, droite: b.right - cadre.left, bas: b.bottom - cadre.top }));
            const retour = aBord ? '' : texteDemiTour(liste);
            demiTour.hidden = !retour;
            if (retour && demiTour.textContent !== retour) demiTour.textContent = retour;
            for (const point of liste) {
                vus.add(point.id);
                const r = repere(point.id);
                r.noeud.hidden = !point.ecran;
                if (!point.ecran) continue;
                // Le losange grossit à l'approche (CSS : --wt-echelle) ; l'étiquette garde sa taille de texte
                r.noeud.style.transform = `translate(${point.ecran.x.toFixed(1)}px, ${point.ecran.y.toFixed(1)}px)`;
                r.losange.style.setProperty('--wt-echelle', echelleRepere(point.distance).toFixed(2));
                if (point.mission !== r.mission) {
                    r.mission = point.mission;
                    r.noeud.classList.toggle('wt-repere--offre', point.mission === 'offre');
                    r.noeud.classList.toggle('wt-repere--cible', point.mission === 'cible');
                    r.noeud.classList.toggle('wt-repere--monument', point.mission === 'monument');
                    r.signe.hidden = point.mission !== 'offre';
                }
                if (point.cache !== r.cache) {
                    r.cache = point.cache;
                    r.noeud.classList.toggle('wt-repere--cache', point.cache);
                }
                const texte = texteRepere(point);
                if (texte !== r.texte) {
                    r.texte = texte;
                    r.etiquette.textContent = texte;
                    r.etiquette.hidden = !texte;
                    r.largeur = texte ? r.etiquette.offsetWidth : 0;
                    r.hauteur = texte ? r.etiquette.offsetHeight : 0;
                }
                if (texte) {
                    // Repère sorti par le côté : pas de bout d'étiquette coupé, ou sous les boutons (#685)
                    r.etiquette.style.visibility = point.ecran.x < 0 || point.ecran.x > ecran ? 'hidden' : '';
                    const ecart = point.mission ? 40 : 22;
                    const y = descenteEtiquette(point.ecran.y, r.hauteur, ecart, hud);
                    const haut = point.ecran.y - ecart - r.hauteur + y;
                    const place = placeLibre(bords, { haut, bas: haut + r.hauteur, largeur: r.largeur, ecran });
                    r.etiquette.style.translate = `${decalageEtiquette(point.ecran.x, r.largeur, ecran, place).toFixed(1)}px ${y.toFixed(1)}px`;
                }
            }
            for (const [id, r] of reperes) {
                if (!vus.has(id)) { r.noeud.remove(); reperes.delete(id); }
            }
        },
    };
}
