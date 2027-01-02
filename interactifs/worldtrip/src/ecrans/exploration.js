/*
 * Écran d'exploration : la scène 3D en plein écran (sous l'en-tête commun de Navinum), avec par-dessus, en HTML, un
 * affichage « arcade » en éléments séparés (#513) : le titre de la destination en grand à l'arrivée seulement (4 s, puis
 * dans le Menu), la ligne « À faire » dépliable, les pastilles de l'équipe, les boutons « Lou » (sa bulle : bulle-lou.js), « Carnet » avec ses
 * compteurs (objets, monuments, missions, #780), ceux de la voix à plusieurs et « Menu » (icônes seules sur téléphone) ;
 * le bouton d'action rond (#780 : un symbole et un verbe ; le nom est au-dessus du point) quand un point d'intérêt est à portée, les repères des points d'intérêt, la barre de progression
 * du voyage (bord bas), le bouton « Touches » qui replie le rappel des touches
 * (ordinateur) et le joystick commun (tactile, en bas à droite, composant nv-joystick du thème ; hors de la scène pour
 * que son toucher ne tourne pas la caméra). Placement par format : styles.css. Le canvas est une image décrite ; les
 * repères, purement visuels, sont cachés aux lecteurs d'écran (les lieux proches de la bulle de Lou et les annonces en tiennent lieu).
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { etatLocal } from '../etat.js';
import { barreTraversee, rappelPendantTraversee } from '../logique/ferry.js';
import { autourDuPoint, ecarterBulle } from '../logique/compagnon.js';
import { echelleRepere } from '../logique/proximite.js';
import { decalageEtiquette, descenteEtiquette, placeLibre, texteRepere, versLEcran } from '../logique/vue.js';
import { COMPTEURS, dureeCss, gainsDuScore, nomDuCompteur } from '../logique/score.js';
import { ligneAFaire } from './a-faire.js';
import { bandeauMission, carteProposition } from './annonces.js';
import { carteAvis } from './avis.js';
import { bulleLou } from './bulle-lou.js';
import { boutonCompagnon, bulleCompagnon } from './compagnon.js';
import { bulleConseil } from './conseil.js';
import { blocConsignes } from './consignes.js';
import { chevronsDirection } from './direction.js';
import { pastilleJoueur } from './pastille.js';

/** Durée d'affichage du titre de la destination à l'arrivée (#513, variante B). */
export const DUREE_TITRE = 4000;
/** Fin du fondu des blocs après le tour d'arrivée (ms) : un peu plus que l'animation (styles.css, wt-blocs). */
const DUREE_FONDU = 700;

/**
 * Construit l'écran de `destination` (src/logique/voyage.js : son titre ; le texte de sa scène, plan.json, est le nom
 * accessible du canvas). `actions` : { carnet(), menu(), interagir(), lou({ clavier }) (bouton de Lou, #709), carte(), zoomer(sens) (boutons + / −, #517, absents sur un écran tactile), compris(moment), couper(moment) (bulle de conseil, #582), sons() (couper ou remettre les sons, #676),
 * objectif() et avis(avis) (ligne d'objectif et carte d'avis touchées, #685) }. `compagnon` (#484) : { nom }
 * du compagnon de voyage, ou null (absent : son bouton montre une boussole et n'ouvre que les lieux proches). `mini` (#492) : mini-carte d'une grande scène
 * (src/ecrans/carte.js, miniCarte()), ou null. `touchesOuvertes` (#513) : rappel des touches déplié (premier lancement) ; `sons` : sons du jeu activés.
 * Rend { racine, canvas, zone, joystick, ips, voix, arrivee(), tour(etat), compteurs(c), action(a), reperes(liste),
 * progression(p), objectif(o), distance(texte, angle), nouvelObjectif(texte, { ouvrir }), aFaireOuvert, aFaireCouvre(point), marcher(position), equipe(membres), consignes(lignes), proposition(p), nouvelleMission(n), parole(etat), noms(liste), bulle, lou, ferme(texte),
 * chargementQuartier(etat), plaques(liste) }.
 */
export function ecranExploration(actions, destination, compagnon = null, mini = null, { touchesOuvertes = false, sons = true } = {}) {
    const titre = destination.titre || etatLocal.nom;
    const canvas = el('canvas', { class: 'wt-canvas', role: 'img', 'aria-label': destination.scene.texte });
    const joystick = el('div', { class: 'nv-joystick wt-joystick', 'aria-hidden': 'true' }, el('span', { class: 'nv-joystick__bouton' }));
    const calque = el('div', { class: 'wt-reperes', 'aria-hidden': 'true' });
    const ips = etatLocal.afficherIps ? el('p', { class: 'wt-ips', 'aria-hidden': 'true' }, '…') : null;
    // Rappel des touches (ordinateur, #513) : replié dans un bouton « Touches », déplié au premier lancement
    // (`touchesOuvertes`) ; caché sur écran tactile (styles.css)
    const listeTouches = el('p', { class: 'wt-touches__liste nv-petit', id: 'wt-touches-liste', hidden: !touchesOuvertes },
        'ZQSD : se déplacer · Maj : courir · souris : caméra · molette, + − : zoom · E : interagir · J : carnet'
        + ` · C ou Tab : ${compagnon?.nom ?? 'lieux proches'}${mini ? ' · M : carte' : ''} · Échap : menu`);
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
    // Compteurs du carnet (#513, #780), à côté de son livre : icône et « 1/3 », chacun un bouton qui ouvre son onglet (#809)
    const score = Object.fromEntries(COMPTEURS.map((cle) => {
        const nombre = el('span', { class: 'wt-score__nombre' });
        return [cle, { nombre, noeud: el('button', { type: 'button', class: `wt-score__compteur wt-score__compteur--${cle}`, onclick: () => actions.carnet(cle) }, icone(cle === 'missions' ? 'drapeau' : cle), nombre), minuterie: null }];
    }));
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
    let minuterieFondu = null;
    // Zoom de la caméra (#517) : pour qui ne pince pas ; boutons discrets à droite, à mi-hauteur (hors du joystick,
    // des boutons du HUD et de la mini-carte). Pas de focus au clic : les raccourcis de la scène restent actifs.
    // Écran tactile : on pince, ou « Distance de la caméra » dans le menu (#765).
    const boutonZoom = (texte, nom, sens, touche) => el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-zooms__bouton', 'aria-label': nom, title: nom, 'aria-keyshortcuts': touche,
        onpointerdown: (e) => e.preventDefault(), onclick: () => actions.zoomer?.(sens),
    }, texte);
    const zooms = etatLocal.mobile ? null : el('div', { class: 'wt-zooms', role: 'group', 'aria-label': 'Zoom de la caméra' },
        boutonZoom('+', 'Rapprocher la caméra (+)', -1, '+'), boutonZoom('−', 'Éloigner la caméra (−)', 1, '-'));
    // Boutons du jeu : icône + libellé ; sur téléphone, l'icône seule (le libellé reste le nom accessible, styles.css)
    const bouton = (nom, texte, onclick, raccourci) => el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton', onclick, 'aria-keyshortcuts': raccourci, title: texte,
    }, icone(nom), el('span', { class: 'wt-hud__libelle' }, texte));
    // Un seul bouton pour être guidé et choisir un lieu proche (#709). Au clavier (`detail` 0), le focus va dans la bulle
    const surLou = (e) => actions.lou({ clavier: e.detail === 0 });
    const boutonLou = compagnon ? boutonCompagnon(compagnon.nom, surLou) : bouton('autour', 'Lieux proches', surLou, 'C Tab');
    if (!compagnon) boutonLou.addEventListener('pointerdown', (e) => e.preventDefault());
    const boutonCarnet = bouton('carnet', 'Carnet', () => actions.carnet(), 'J');
    // Page de monument pas encore ouverte (#685) : pastille sur le carnet, lue avec son nom
    const nouveau = el('span', { class: 'wt-hud__nouveau', hidden: true });
    boutonCarnet.append(nouveau);
    const nommerCarnet = () => boutonCarnet.setAttribute('aria-label', `Carnet${nouveau.hidden ? '' : ' ; nouvelle page'}`);
    const blocCarnet = el('div', { class: 'wt-hud__carnet', role: 'group', 'aria-label': 'Carnet de voyage' },
        boutonCarnet, el('div', { class: 'wt-score' }, COMPTEURS.map((cle) => score[cle].noeud)));
    const avis = carteAvis({ surOuvrir: (a) => actions.avis?.(a) });
    // Sons du jeu (#676) : même réglage que la case du menu, à portée de main
    const etatSons = el('span', { class: 'sr-only' });
    const boutonSons = el('button', {
        type: 'button', class: 'nv-bouton wt-hud__bouton wt-sons', onpointerdown: (e) => e.preventDefault(), onclick: () => actions.sons?.(),
    }, icone('son', 'wt-sons__icone'), icone('sonCoupe', 'wt-sons__icone-coupes'), el('span', { class: 'wt-hud__libelle' }, 'Sons du jeu'), etatSons);
    const boutonAction = el('button', {
        type: 'button', class: 'wt-action', hidden: true, onclick: actions.interagir, 'aria-keyshortcuts': 'E',
    });
    const aFaire = ligneAFaire({ quitter: () => zone.focus({ preventScroll: true }) });
    const bandeau = aFaire.noeud;
    // Équipe du voyage à plusieurs (#406) : une pastille par joueur (avatar ou initiale à sa couleur, #513) ; nom et
    // statut lus par les lecteurs d'écran et dans l'infobulle. Cachée en jouant seul.
    const listeEquipe = el('ul', { class: 'wt-equipe__liste' });
    const equipe = el('section', { class: 'wt-equipe', 'aria-label': 'Équipe', hidden: true }, listeEquipe);
    // Mission proposée à l'équipe et bandeau « Nouvelle mission » (#769)
    const proposition = carteProposition({ quitter: () => zone.focus({ preventScroll: true }) });
    const nouvelle = bandeauMission({ surFermer: () => actions.bandeauVu?.() });
    // Consignes d'équipe (#406, partie 2) : « 2/3 prêts » pour partir, indice d'une ville sans compagnon. Le compte
    // à rebours change chaque seconde : pas de zone lue ici (les annonces du jeu en tiennent lieu)
    const consignesEquipe = blocConsignes({ quitter: () => zone.focus({ preventScroll: true }) });
    const consignes = consignesEquipe.noeud;
    // Messages vocaux (#406, api.voix) : « Parler » se maintient ; « Écouter » si le
    // navigateur a bloqué la lecture. Rangés avec les boutons du HUD (#528 : ils flottaient au milieu de l'écran),
    // icône + libellé (icône seule sur téléphone, styles.css) ; « Léa parle… » avec les infos. Cachés quand la voix n'est pas
    // disponible (seul, mode borne, désactivée)
    const boutonVoix = (nom, texte) => {
        const libelle = el('span', { class: 'wt-hud__libelle' }, texte);
        const noeud = el('button', { type: 'button', class: `nv-bouton wt-hud__bouton wt-voix__${nom}`, hidden: true, title: texte }, icone(nom), libelle);
        return { noeud, libelle };
    };
    const vParler = boutonVoix('parler', 'Parler');
    const vEcouter = boutonVoix('ecouter', 'Écouter');
    const voix = {
        parler: vParler.noeud,
        ecouter: vEcouter.noeud,
        parle: el('p', { class: 'wt-voix__parle nv-petit', hidden: true }),
    };
    // Compagnon de voyage (#484) : bulle au-dessus de lui (dans le calque des repères)
    const bulle = compagnon ? bulleCompagnon({ obstacles: () => [...elementsPoses(), ...noms.values(), aPortee?.etiquette, aPortee?.losange] }) : null;
    if (bulle) calque.append(bulle.noeud);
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
    // Trajet dans le noir (#866) : entre la scène et le calque, où le compagnon a sa bulle
    const noir = el('div', { class: 'wt-noir', 'aria-hidden': 'true' });
    // La scène prend le focus à l'entrée (main.js) : les raccourcis Tab et Entrée y sont ceux du jeu
    const zone = el('div', { class: 'wt-scene', tabindex: '-1' }, canvas, noir, calque);
    let noeudMini = mini?.noeud ?? null;
    // Ligne « À faire », carte d'avis et consignes d'équipe
    const infos = el('div', { class: 'wt-hud__infos' }, bandeau, proposition.attente, avis.noeud, consignes, voix.parle, ips);
    const boutonsHud = el('nav', { class: 'wt-hud__boutons', 'aria-label': 'Exploration' },
        boutonLou,
        blocCarnet,
        voix.ecouter, voix.parler,
        boutonSons,
        bouton('menu', 'Menu', actions.menu, 'Escape'));
    // Conseils de la première fois (#582) : la bulle de la mission se pose sous sa ligne (la barre, tout en bas, n'a pas de
    // place au-dessus d'elle sur un téléphone), le halo montre la mission et la barre
    const elementsPoses = () => [bandeau, proposition.noeud, proposition.attente, avis.noeud, ...consignes.children, voix.parle, ...boutonsHud.children, equipe, boutonAction, noeudMini, zooms, joystick, texteSuite, ...document.querySelectorAll('.nv-coins, .nv-tete')];
    const direction = chevronsDirection({ obstacles: elementsPoses });
    const lou = bulleLou({ ancre: boutonLou, obstacles: elementsPoses, quitter: () => zone.focus({ preventScroll: true }) });
    const conseil = bulleConseil({
        cibles: {
            boussole: { halos: [bandeau], ancre: bandeau, cotes: ['dessous'] },
            personnage: { halos: [boutonAction], ancre: boutonAction, cotes: ['dessus', 'gauche'] },
            mission: { halos: [bandeau, progression], ancre: bandeau, cotes: ['dessous'] },
            objet: { halos: [blocCarnet], ancre: blocCarnet, cotes: ['dessous', 'gauche'] },
            monument: { halos: [bandeau], ancre: bandeau, cotes: ['dessous'] },
        },
        obstacles: elementsPoses,
        actions: { compris: actions.compris, couper: actions.couper, quitter: () => zone.focus({ preventScroll: true }) },
    });
    // Suivre un lead (#781) : « Tu suis Léa », à la place du joystick
    const texteSuite = el('p', { class: 'wt-suite nv-petit', hidden: true });
    const racine = el('section', { class: mini ? 'wt-jeu wt-jeu--carte' : 'wt-jeu', 'aria-label': titre },
        conseil.noeud, // avant la scène : Maj + Tab y mène (Tab est un raccourci du jeu)
        proposition.noeud,
        zone,
        // Éléments du HUD indépendants (#513), placés chacun par styles.css selon le format (grille .wt-hud)
        el('header', { class: 'wt-hud' },
            carteTitre,
            infos,
            boutonsHud,
            equipe),
        lou.noeud,
        boutonAction,
        ferme,
        chargementQuartier,
        traversee,
        mini?.noeud,
        zooms,
        joystick,
        texteSuite,
        touches,
        progression,
        nouvelle.noeud,
        direction.noeud,
        annonceScore,
        conseil.annonce,
        aFaire.annonce,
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

    /** Le doigt qui a passé le tour est encore posé : les boutons revenus dessous ne le prennent pas, le temps qu'il se lève. */
    function ignorerCeDoigt() {
        const rendre = () => racine.classList.remove('wt-jeu--geste');
        const leve = () => setTimeout(rendre, 400); // le clic du navigateur suit le doigt levé
        racine.classList.add('wt-jeu--geste');
        for (const fin of ['pointerup', 'pointercancel']) racine.addEventListener(fin, leve, { once: true });
        setTimeout(rendre, 1500); // au clavier, aucun doigt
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
    /** Repère du point à portée, avec son nom (#780), ou null : la bulle du compagnon ne le couvre pas. */
    let aPortee = null;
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
        /** « Tu suis Léa » (#781), le joystick caché ; '' : rien. */
        suite(texte) {
            if (texteSuite.textContent === texte) return;
            texteSuite.textContent = texte;
            texteSuite.hidden = !texte;
            racine.classList.toggle('wt-jeu--mene', Boolean(texte));
        },
        ips,
        voix,
        /** Bulle du compagnon (src/ecrans/compagnon.js), ou null. */
        bulle,
        /** Bulle du bouton de Lou (src/ecrans/bulle-lou.js, #709) : « Ne me guide plus », lieux proches, indice. */
        lou,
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
        /** Tour d'arrivée (#828), à chaque image : { cache, fondu, geste } (src/logique/tour-ecran.js). Le titre et la scène restent. */
        tour({ cache, fondu, geste }) {
            racine.classList.toggle('wt-jeu--tour', cache);
            if (geste) ignorerCeDoigt();
            if (!fondu) return;
            clearTimeout(minuterieFondu);
            racine.classList.add('wt-jeu--fondu');
            minuterieFondu = setTimeout(() => racine.classList.remove('wt-jeu--fondu'), DUREE_FONDU);
        },
        /**
         * Compteurs du carnet (#780) : `c` = { objets, monuments, missions }, chacun { faites, total }. Un compteur sans total
         * (destination sans objet, voyage sans monument) est caché.
         */
        compteurs(c) {
            for (const cle of COMPTEURS) {
                score[cle].noeud.hidden = !c[cle].total;
                score[cle].nombre.textContent = `${c[cle].faites}/${c[cle].total}`;
                score[cle].noeud.setAttribute('aria-label', nomDuCompteur(cle, c[cle]));
            }
            // Le compteur qui augmente grandit pendant --wt-duree-gain (styles.css, seule source, #525 ; en doré seulement si
            // mouvements réduits)
            const gains = gainsDuScore(dernierScore, c);
            dernierScore = Object.fromEntries(COMPTEURS.map((cle) => [cle, { faites: c[cle].faites, total: c[cle].total }]));
            const duree = gains.length ? dureeCss(getComputedStyle(racine).getPropertyValue('--wt-duree-gain')) : 0;
            for (const g of gains) {
                const s = score[g.cle];
                clearTimeout(s.minuterie);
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
        /** Ligne « À faire » (#690, src/ecrans/a-faire.js) : l'objectif courant, sa distance à chaque image, et son changement. */
        objectif: aFaire.montrer,
        distance: aFaire.distance,
        nouvelObjectif: aFaire.annoncer,
        get aFaireOuvert() { return aFaire.ouvert; },
        /** Le bloc « À faire » déplié couvre-t-il ce point { x, y, derriere } du calque (#811) ? */
        aFaireCouvre(point) {
            const p = aFaire.ouvert && autourDuPoint(point);
            if (!p) return false;
            const [r, cadre] = [aFaire.noeud, calque].map((n) => n.getBoundingClientRect());
            return p.droite > r.left - cadre.left && p.gauche < r.right - cadre.left && p.bas > r.top - cadre.top && p.haut < r.bottom - cadre.top;
        },
        /** À chaque image, la position du joueur : le bloc « À faire » se replie quand il marche (#766). */
        marcher: aFaire.marcher,
        /**
         * Liste de l'équipe : `membres` = [{ nom, initiale, couleur, moi, leader, statut, avatar }]
         * (src/logique/equipe.js) ; vide : cachée (voyage seul).
         */
        equipe(membres) {
            equipe.hidden = membres.length === 0;
            listeEquipe.replaceChildren(...membres.map((m) => {
                return el('li', {
                    class: `wt-equipe__membre wt-equipe__membre--${m.statut}`,
                    title: `${m.moi ? `${m.nom} (toi)` : m.nom}${STATUTS[m.statut] ?? ''}`,
                },
                pastilleJoueur(m),
                el('span', { class: 'wt-equipe__nom' }, m.moi ? `${m.nom} (toi)` : m.nom,
                    el('span', { class: 'wt-equipe__statut' }, STATUTS[m.statut] ?? '')));
            }));
        },
        /** Consignes d'équipe (src/ecrans/consignes.js) ; aucune ligne : cachées. */
        consignes: consignesEquipe.montrer,
        /** Mission proposée à l'équipe, et bandeau « Nouvelle mission » (à chaque image) : src/ecrans/annonces.js ; null : cachés. */
        proposition: proposition.montrer,
        nouvelleMission: nouvelle.montrer,
        /** Messages vocaux : état de `api.voix` ({ disponible, micro, parle, lectureBloquee, restant }). */
        parole(v) {
            const visible = Boolean(v.disponible || v.micro);
            voix.parler.hidden = !visible;
            vParler.libelle.textContent = v.micro ? `Parler · ${Math.ceil((v.restant ?? 0) / 1000)} s` : 'Parler';
            voix.ecouter.hidden = !v.lectureBloquee;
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
         * Plaques de rue des carrefours proches (#492) : `liste` = [{ cle, noms, fleches, ecran: { x, y } | null }]. Une plaque
         * émaillée par rue, empilées au coin, avec ses flèches (#809, flechesDeRue()) tournées à chaque image vers la rue ; visuelles (le jeu annonce le carrefour le plus proche).
         */
        plaques(liste) {
            const vus = new Set();
            for (const p of liste) {
                vus.add(p.cle);
                if (!plaques.has(p.cle)) {
                    const noeud = el('div', { class: 'wt-plaques' }, p.noms.map((nom, i) => el('span', { class: 'wt-plaque' }, nom,
                        p.fleches[i].map((f) => icone(f.signe === 'double' ? 'traverse' : 'vers', 'wt-plaque__fleche')))));
                    calque.append(noeud);
                    noeud.fleches = [...noeud.querySelectorAll('.wt-plaque__fleche')];
                    plaques.set(p.cle, noeud);
                }
                const noeud = plaques.get(p.cle);
                noeud.hidden = !p.ecran;
                if (!p.ecran) continue;
                noeud.style.transform = `translate(${p.ecran.x.toFixed(1)}px, ${p.ecran.y.toFixed(1)}px)`;
                const tours = p.fleches.flat().map((f) => `rotate(${f.degres}deg)`);
                noeud.fleches.forEach((n, i) => { if (n.style.transform !== tours[i]) n.style.transform = tours[i]; });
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
        /** Carte d'avis (#685), à chaque image : l'avis, ou null (cachée). */
        avis: avis.montrer,
        /** Pastille du carnet (#685) : `n` pages pas encore ouvertes ; le bouton bouge quand il en arrive une. */
        nouvellesPages(n) {
            const arrive = n > (nouveau.pages ?? 0);
            nouveau.pages = n;
            nouveau.hidden = n === 0;
            nommerCarnet();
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
        /** L'écran s'assombrit, ou la scène revient (#866). */
        noir: (oui) => racine.classList.toggle('wt-jeu--noir', oui),
        /** Bulle de conseil (#582) : { cle, moment, contenu() } (nœuds du texte), à chaque image ; null : cachée. */
        conseil: conseil.montrer,
        /** Chevrons (#779), à chaque image : { cote: 'gauche' | 'droite', type: 'virage' | 'demi-tour' }, ou null (cachés). */
        direction: direction.montrer,
        /** Bouton « Passer » (le focus y va au départ du véhicule). */
        boutonPasser,
        /** Bouton d'action (#780), à chaque image : { verbe, symbole, nom } (actionPour()) du point à portée ; null : caché. */
        action(a) {
            boutonAction.hidden = !a;
            const nom = a && `${a.verbe} · ${a.nom}`;
            if (!a || boutonAction.getAttribute('aria-label') === nom) return;
            boutonAction.setAttribute('aria-label', nom);
            boutonAction.replaceChildren(el('span', { class: 'wt-action__rond' }, icone(a.symbole)), el('span', { class: 'wt-action__verbe' }, a.verbe));
        },
        /**
         * Place les repères : `liste` = [{ id, ecran: { x, y } | null, distance, libelle, aPortee, mission, cache }]. L'étiquette
         * (le nom, sans distance, #709) n'apparaît que tout près ; un point absent de la liste (objet ramassé) perd son repère.
         * `mission` (#392) : 'offre' (« ! » : ce personnage confie une mission) ou 'cible' (lieu de l'étape en cours), en corail ;
         * 'monument' (#685 : à découvrir), en turquoise ; null sinon. `principal` (#690) : l'objectif courant, un seul
         * (texteRepere()). `cache` : un bâtiment le cache, losange en contour.
         */
        reperes(liste) {
            const vus = new Set();
            const ecran = calque.clientWidth;
            // Bas du HUD du haut : une étiquette lointaine, à l'horizon, passerait dessous
            const hud = Math.max(...[aFaire.ligne, avis.noeud].map((n) => n.getBoundingClientRect().bottom)) - calque.getBoundingClientRect().top;
            // Boutons des bords : une étiquette passerait dessous (#685)
            const cadre = calque.getBoundingClientRect();
            const dansLeCalque = (n) => {
                const b = n.getBoundingClientRect();
                return { gauche: b.left - cadre.left, haut: b.top - cadre.top, droite: b.right - cadre.left, bas: b.bottom - cadre.top };
            };
            const bords = [boutonsHud, zooms, noeudMini].filter(Boolean).map(dansLeCalque);
            aPortee = null;
            for (const point of liste) {
                vus.add(point.id);
                const r = repere(point.id);
                r.noeud.hidden = !point.ecran;
                r.noeud.classList.toggle('wt-repere--a-portee', Boolean(point.aPortee));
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
                // Une seule mission est conseillée (#690) : les autres « ! » restent, plus discrets
                r.noeud.classList.toggle('wt-repere--discret', point.mission === 'offre' && !point.principal);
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
                    // Celui à portée garde son nom, au bord de l'écran : le bouton d'action ne le dit plus (#780)
                    r.etiquette.style.visibility = !point.aPortee && (point.ecran.x < 0 || point.ecran.x > ecran) ? 'hidden' : '';
                    const ecart = point.mission ? 40 : 22;
                    const y = descenteEtiquette(point.ecran.y, r.hauteur, ecart, hud);
                    const haut = point.ecran.y - ecart - r.hauteur + y;
                    if (point.aPortee) {
                        aPortee = r;
                        const taille = { largeur: ecran, hauteur: calque.clientHeight };
                        const place = versLEcran({ x: point.ecran.x, haut, largeur: r.largeur, hauteur: r.hauteur }, taille, hud);
                        const genes = [...elementsPoses(), ferme, traversee, lou.noeud, conseil.noeud].filter((n) => n?.getClientRects().length).map(dansLeCalque);
                        const { dx, dy } = ecarterBulle(place, genes, taille);
                        r.etiquette.style.translate = `${(place.gauche + dx + r.largeur / 2 - point.ecran.x).toFixed(1)}px ${(place.haut + dy - (haut - y)).toFixed(1)}px`;
                        continue;
                    }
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
