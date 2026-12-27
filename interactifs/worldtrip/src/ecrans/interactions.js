/*
 * Panneaux des interactions : dialogue avec un PNJ, fiche d'un objet, départ vers la destination suivante, carnet de
 * voyage, « Autour de moi ». Textes de la configuration (nom, métier, répliques, fiches), déjà revérifiés par
 * src/logique/voyage.js (`point.donnees`) : textContent, jamais du HTML (voir affichage/dom.js).
 */
import { el } from '../affichage/dom.js';
import { REGLE, ouAllerPour } from '../logique/objectif.js';
import { cleLieu, cleObjet, compteObjets } from '../logique/carnet.js';
import { texteMedaille } from '../logique/monuments.js';
import { RAYON_AUTOUR, texteDistance } from '../logique/proximite.js';
import { ouvrirPanneau } from './panneau.js';

/** Nom affiché d'un point d'intérêt : « Rosa, marchande de poissons », « Les citrons de Menton », « Prendre le bateau ». */
export function libelle(point) {
    if (point.type === 'sortie' || point.type === 'ferry') return point.libelle;
    if (point.type === 'pnj') return [point.donnees.nom, point.donnees.metier].filter(Boolean).join(', ');
    return point.donnees.nom;
}

/** Verbe du bouton d'action : « Parler », « Examiner », « Partir », ou celui du point (« Monter à bord », « Monter »). */
export const verbe = (point) => point.verbe ?? ({ pnj: 'Parler', sortie: 'Partir', ferry: 'Monter à bord' }[point.type] ?? 'Examiner');

/** Image d'un objet : celle de la médiathèque, sinon le dessin de sa forme (public/images/<forme>.svg). */
const imageObjet = (objet) => objet.image ?? `images/${objet.forme}.svg`;

/**
 * Dialogue : la réplique du PNJ, deux réponses au choix, puis sa réplique à la réponse choisie. Bulle en bas en
 * portrait, panneau à droite en paysage (styles.css).
 */
export function ouvrirDialogue(point, { surFermer }) {
    const { nom, replique, dialogue } = point.donnees;
    const idReplique = 'wt-replique';
    const bulle = el('p', { id: idReplique, class: 'wt-dialogue__replique' }, replique);
    const choix = el('div', { class: 'wt-dialogue__choix' });
    // La zone `#annonce` de la page est inerte tant que le panneau modal est ouvert : la réponse est lue ici
    const suite = el('div', { class: 'wt-dialogue__suite', 'aria-live': 'polite' });
    const panneau = ouvrirPanneau({
        titre: libelle(point),
        classe: 'wt-panneau--dialogue',
        contenu: [bulle, suite, choix],
        decrit: idReplique,
        surFermer,
    });
    const auRevoir = () => {
        const bouton = el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal', 'aria-describedby': 'wt-reponse', onclick: () => panneau.fermer(),
        }, 'Au revoir');
        choix.replaceChildren(bouton);
        return bouton;
    };
    const repondre = ({ choix: texte, reponse }) => {
        const bouton = auRevoir();
        suite.replaceChildren(
            el('p', { class: 'wt-dialogue__joueur' }, el('span', { class: 'nv-doux' }, 'Toi : '), texte),
            el('p', { id: 'wt-reponse', class: 'wt-dialogue__replique' }, el('strong', {}, `${nom} : `), reponse));
        bouton.focus();
    };
    // Sans choix configuré (textes vides), seulement « Au revoir »
    if (dialogue.length) choix.append(...dialogue.map((d) => el('button', { type: 'button', class: 'nv-bouton', onclick: () => repondre(d) }, d.choix)));
    else auRevoir();
    choix.querySelector('button').focus();
    return panneau;
}

/** Fiche d'un objet : nom, dessin, texte ; « Mettre dans le carnet » ou « Laisser ». */
export function ouvrirFiche(point, { surRamasser, surFermer }) {
    const { nom, texte } = point.donnees;
    let pris = false;
    let panneau = null;
    const mettre = el('button', {
        type: 'button',
        class: 'nv-bouton nv-bouton--principal',
        onclick: () => { pris = true; panneau.fermer(); },
    }, 'Mettre dans le carnet');
    panneau = ouvrirPanneau({
        titre: nom,
        classe: 'wt-panneau--fiche',
        decrit: 'wt-fiche-texte',
        contenu: [
            el('img', { class: 'wt-fiche__dessin', src: imageObjet(point.donnees), alt: '', width: '160', height: '120' }),
            el('p', { id: 'wt-fiche-texte' }, texte),
            el('div', { class: 'wt-panneau__actions' },
                mettre,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Laisser')),
        ],
        focus: mettre,
        // Une fois la fiche fermée : ramasser peut ouvrir « Choisis un pseudo » (#677)
        surFermer: () => {
            surFermer();
            if (pris) surRamasser();
        },
    });
    return panneau;
}

/**
 * Point de sortie : partir vers la destination `suivante` (son titre), ou rester. `surPartir()` après la fermeture du
 * panneau. `avertissement` : ce qui sera perdu en partant (mission en cours, #392), ou null.
 */
export function ouvrirSortie(point, suivante, { avertissement = null, texteBouton = 'Partir', surPartir, surFermer }) {
    let partir = false;
    let panneau = null;
    const bouton = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { partir = true; panneau.fermer(); },
    }, texteBouton);
    panneau = ouvrirPanneau({
        titre: point.libelle,
        classe: 'wt-panneau--sortie',
        decrit: 'wt-sortie-texte',
        contenu: [
            el('p', { id: 'wt-sortie-texte' }, `Prochaine destination : ${suivante.titre}.`),
            avertissement ? el('p', { class: 'nv-alerte' }, avertissement) : null,
            el('div', { class: 'wt-panneau__actions' },
                bouton,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Rester ici')),
        ],
        focus: bouton,
        surFermer: () => {
            surFermer();
            if (partir) surPartir();
        },
    });
    return panneau;
}

/**
 * Passeur du ferry-boat (#492) : où va le bateau, combien de temps, son histoire, puis « Monter à bord » ; si un quai
 * est dans un quartier fermé (src/logique/ferry.js traverseePermise()), la mission qui l'ouvre et « Voir sur la
 * carte » à la place. `surMonter` / `surCarte` sont appelés une fois le panneau fermé.
 */
export function ouvrirFerry(point, { ferry, vers, ferme = null, surMonter, surCarte = null, surFermer }) {
    let suite = null;
    let panneau = null;
    const choisir = (f) => { suite = f; panneau.fermer(); };
    const principal = ferme
        ? (surCarte ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => choisir(surCarte) }, 'Voir sur la carte') : null)
        : el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => choisir(surMonter) }, 'Monter à bord');
    const minutes = ferry.duree >= 60 ? `${Math.round(ferry.duree / 60)} min` : `${ferry.duree} s`;
    // Bateau de l'équipe à ce quai (#535) : attente restante, mise à jour à chaque image par main.js (attente())
    const ligneAttente = el('p', { class: 'wt-ferry__attente', hidden: true });
    panneau = ouvrirPanneau({
        titre: point.libelle,
        classe: 'wt-panneau--ferry',
        decrit: 'wt-ferry-texte',
        contenu: [
            el('p', { id: 'wt-ferry-texte' }, ferme
                ? `${ferry.passeur} : pas de traversée pour l’instant, « ${ferme.nom} » est fermé. La mission « ${ferme.mission.titre} » l’ouvrira.`
                : `${ferry.passeur} : en face, ${vers.nom}. Environ ${minutes} de traversée.`),
            ferry.histoire ? el('p', { class: 'nv-doux' }, ferry.histoire) : null,
            ligneAttente,
            el('div', { class: 'wt-panneau__actions' },
                principal,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Rester à quai')),
        ],
        focus: principal ?? undefined,
        surFermer: () => {
            surFermer();
            suite?.();
        },
    });
    panneau.attente = (texte) => montrerAttente(ligneAttente, texte);
    return panneau;
}

/**
 * Cocher d'une ligne à plusieurs arrêts (#555) : l'histoire, les arrêts où l'on peut aller (durée ; arrêt d'un quartier
 * fermé : la mission qui l'ouvre), puis « Monter ». `arrets` : destinationsDepuis() de ferry.js ; `surMonter(id)` et
 * `surCarte` sont appelés une fois le panneau fermé. Même `attente()` que le panneau du passeur.
 */
export function ouvrirLigne(point, { ligne, arrets, surMonter, surCarte = null, surFermer }) {
    let suite = null;
    let panneau = null;
    const choisir = (f) => { suite = f; panneau.fermer(); };
    const ouverts = arrets.filter((a) => !a.ferme);
    let choix = ouverts[0]?.arret.id ?? null;
    const lignes = arrets.map(({ arret, duree, ferme }) => el('label', { class: `wt-ligne__arret${ferme ? ' wt-ligne__arret--ferme' : ''}` },
        el('input', {
            type: 'radio', name: 'wt-ligne-arret', value: arret.id, checked: arret.id === choix, disabled: Boolean(ferme),
            onchange: () => { choix = arret.id; },
        }),
        el('span', { class: 'wt-ligne__nom' }, arret.nom),
        el('span', { class: 'nv-petit nv-doux' }, ferme ? `fermé : mission « ${ferme.mission.titre} »` : `environ ${Math.round(duree)} s`)));
    const principal = choix
        ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => choisir(() => surMonter(choix)) }, ligne.mots.monter)
        : surCarte ? el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => choisir(surCarte) }, 'Voir sur la carte') : null;
    const ligneAttente = el('p', { class: 'wt-ferry__attente', hidden: true });
    const choixArret = el('fieldset', { class: 'wt-ligne' }, el('legend', {}, 'Descendre à'), lignes);
    panneau = ouvrirPanneau({
        titre: point.libelle,
        classe: 'wt-panneau--ferry',
        decrit: 'wt-ligne-texte',
        contenu: [
            el('p', { id: 'wt-ligne-texte', class: 'nv-doux' }, ligne.histoire || `${ligne.passeur} : où vas-tu ?`),
            ligneAttente,
            choixArret,
            el('div', { class: 'wt-panneau__actions' },
                principal,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, ligne.mots.rester)),
        ],
        focus: principal ?? undefined,
        surFermer: () => {
            surFermer();
            suite?.();
        },
    });
    // Voiture de l'équipe en cours : on va où va son lanceur (ou on l'attend), l'arrêt n'est plus à choisir
    panneau.attente = (texte) => {
        montrerAttente(ligneAttente, texte);
        choixArret.hidden = Boolean(texte);
    };
    return panneau;
}

/** Ligne du véhicule de l'équipe dans un panneau (src/logique/ferry.js attenteAuPasseur()) ; null : cachée. */
function montrerAttente(ligne, texte) {
    ligne.hidden = !texte;
    if (texte && ligne.textContent !== texte) ligne.textContent = texte;
}

/** Une mission de l'onglet « Missions » (src/logique/missions.js `missionsDuCarnet()`). */
function ligneMission(m) {
    if (m.etat === 'a-decouvrir') {
        return el('li', { class: 'wt-carnet__mission wt-carnet__mission--a-decouvrir' },
            el('span', { class: 'wt-carnet__case wt-carnet__case--mission', 'aria-hidden': 'true' }, '?'), 'Mission à découvrir');
    }
    if (m.etat === 'en-cours') {
        return el('li', { class: 'wt-carnet__mission wt-carnet__mission--en-cours' },
            el('p', { class: 'wt-carnet__mission-titre' }, m.titre, el('span', { class: 'nv-petit nv-doux' }, ` · en cours, étape ${m.etape}/${m.total}`)),
            el('p', { class: 'nv-petit' }, m.consigne));
    }
    const bilan = [m.xp ? `+${m.xp} XP` : null, m.indices ? `${m.indices} indice${m.indices > 1 ? 's' : ''}` : 'sans indice'].filter(Boolean).join(' · ');
    return el('li', { class: 'wt-carnet__mission wt-carnet__mission--reussie' },
        el('p', { class: 'wt-carnet__mission-titre' }, m.titre, el('span', { class: 'nv-petit nv-doux' }, ` · réussie · ${bilan}`)),
        // Explications retirées de la mémoire (borner(), les plus anciennes d'abord) : la réussite seule, sans liste vide
        m.explications.length ? el('details', { class: 'wt-carnet__apprises' },
            el('summary', {}, `Choses apprises (${m.explications.length})`),
            el('ul', {}, m.explications.map((t) => el('li', {}, t)))) : null);
}

/** Onglet « Missions » : par destination qui en a, ses missions réussies, en cours et à découvrir, niveau par niveau (#695). */
function listeMissions(missions) {
    return missions.destinations.map((d, i) => {
        const idTitre = `wt-carnet-missions-${i}`;
        return el('section', { class: 'wt-carnet__destination', 'aria-labelledby': idTitre },
            el('h3', { id: idTitre, class: 'wt-panneau__sous-titre' }, d.titre),
            d.niveaux?.length ? d.niveaux.map((n) => niveauDuCarnet(n, d.missions)) : listeDesMissions(d.missions));
    });
}

const listeDesMissions = (missions) => el('ul', { class: 'wt-carnet__missions' }, missions.map(ligneMission));

/** Un niveau de la ville (#695) : « 1 · Premiers pas 2/2 », à déplier pour relire ses missions réussies ; celui joué montre toutes les siennes. */
function niveauDuCarnet(n, missions) {
    const ligne = [el('span', {}, `${n.nom} ${n.faites}/${n.total}`),
        el('span', { class: 'nv-petit nv-doux' }, n.joue ? ' · ton niveau' : n.faites === n.total ? ' · terminé' : '')];
    if (n.joue) return el('div', { class: 'wt-carnet__niveau' }, el('h4', { class: 'wt-carnet__niveau-titre' }, ligne), listeDesMissions(missions));
    if (!n.reussies.length) return el('p', { class: 'wt-carnet__niveau wt-carnet__niveau-titre' }, ligne);
    return el('details', { class: 'wt-carnet__niveau' },
        el('summary', { class: 'wt-carnet__niveau-titre' }, ligne), listeDesMissions(n.reussies));
}

/**
 * Onglets du carnet (« Objets », « Missions n/N ») : motif ARIA des onglets, flèches gauche et droite, Début et Fin.
 * `onglets` : [{ id, titre, contenu }]. Seul le contenu de l'onglet choisi défile. `depart` : l'onglet ouvert d'abord ;
 * `surChoisir(id)` : un onglet est montré.
 */
function onglets(liste, depart, surChoisir) {
    const premier = Math.max(0, liste.findIndex((o) => o.id === depart));
    const tabs = liste.map((o, i) => el('button', {
        type: 'button', role: 'tab', id: `wt-onglet-${o.id}`, class: 'wt-onglet', 'aria-controls': `wt-carnet-${o.id}`,
        'aria-selected': String(i === premier), tabindex: i === premier ? '0' : '-1', onclick: () => choisir(i),
    }, o.titre));
    const panneaux = liste.map((o, i) => el('div', {
        role: 'tabpanel', id: `wt-carnet-${o.id}`, class: 'wt-carnet__liste', 'aria-labelledby': `wt-onglet-${o.id}`, hidden: i !== premier,
    }, o.contenu));
    function choisir(n, focus = false) {
        tabs.forEach((t, i) => {
            t.setAttribute('aria-selected', String(i === n));
            t.tabIndex = i === n ? 0 : -1;
            panneaux[i].hidden = i !== n;
        });
        if (focus) tabs[n].focus();
        surChoisir(liste[n].id);
    }
    const barre = el('div', {
        role: 'tablist', class: 'wt-onglets', 'aria-label': 'Carnet',
        onkeydown: (e) => {
            const n = tabs.indexOf(document.activeElement);
            if (n < 0) return;
            const cible = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: tabs.length - 1 }[e.key];
            if (cible === undefined) return;
            e.preventDefault();
            choisir((cible + tabs.length) % tabs.length, true);
        },
    }, tabs);
    return [barre, ...panneaux];
}

/**
 * Pages de monuments du carnet (#493, maquette « page de monument ») : une page à la fois, « ‹ » et « › » pour passer
 * de l'une à l'autre, compteur « 3/8 ». Page découverte : lieu, nom, texte, « Le savais-tu ? », ce qui reste pour la
 * médaille et « Voir sur la carte » ; page à découvrir : son nom et le lieu où aller. `monuments` : monumentsDuCarnet() ;
 * `voirSurLaCarte(page)` : une fonction qui ferme le carnet et ouvre la carte, ou null (pas de carte pour cette page).
 * Commence par `depart` (identifiant d'un monument), sinon par la première page nouvelle, puis découverte (sinon la première). #685 :
 * `position` : du joueur, pour dire à quelle distance est une page à découvrir de sa ville (`ville` : son rang) ; `surPage(page)` : page montrée.
 */
export function pagesMonuments(monuments, voirSurLaCarte, fermer, { depart = null, position = null, ville = null, surPage = () => {} } = {}) {
    const { pages } = monuments;
    const plusieurs = pages.some((p) => p.destination !== pages[0].destination);
    const trouver = (test) => { const n = pages.findIndex(test); return n < 0 ? null : n; };
    let rang = trouver((p) => p.monument.id === depart && (ville === null || p.destination === ville))
        ?? trouver((p) => p.nouveau) ?? trouver((p) => p.decouvert) ?? 0;
    const page = el('article', { class: 'wt-monument', 'aria-live': 'polite' });
    const compteur = el('span', { class: 'wt-monument__compteur nv-petit' });
    const precedente = el('button', { type: 'button', class: 'nv-bouton wt-monument__nav', 'aria-label': 'Page précédente', onclick: () => montrer(rang - 1) }, '‹');
    const suivante = el('button', { type: 'button', class: 'nv-bouton wt-monument__nav', 'aria-label': 'Page suivante', onclick: () => montrer(rang + 1) }, '›');
    function montrer(n) {
        rang = (n + pages.length) % pages.length;
        const p = pages[rang];
        const m = p.monument;
        const voir = voirSurLaCarte(p);
        compteur.textContent = `${rang + 1}/${pages.length}`;
        // replaceChildren() écrirait « null » pour un enfant absent (#543) : on ne garde que les nœuds présents
        page.replaceChildren(...[
            el('p', { class: 'wt-monument__lieu nv-petit' }, p.decouvert && m.depuis
                ? `Vu depuis ${m.depuis}` : `${m.lieuNom} · ${p.nouveau ? 'nouvelle page' : p.decouvert ? 'découvert' : 'à découvrir'}`),
            el('h3', { class: 'wt-monument__nom' }, m.nom),
            ...(p.decouvert
                ? [
                    el('p', {}, m.texte),
                    m.saviez ? el('div', { class: 'wt-monument__saviez' }, el('strong', {}, 'Le savais-tu ?'), el('p', {}, m.saviez)) : null,
                    p.obtenu ? el('p', { class: 'nv-petit nv-doux' }, `Page obtenue en passant près de : ${p.obtenu}.`) : null,
                ]
                : [
                    el('p', {}, REGLE),
                    el('p', {}, ouAllerPour(m, { titre: plusieurs ? p.titre : '', position: p.destination === ville ? position : null })),
                ]),
            el('p', { class: 'wt-monument__medaille nv-petit' }, texteMedaille(p.faites, p.total, p.medaille, plusieurs ? p.titre : '')),
            voir ? el('button', { type: 'button', class: 'nv-bouton wt-monument__voir', onclick: () => { fermer(); voir(); } }, 'Voir sur la carte') : null,
        ].filter(Boolean));
        surPage(p);
    }
    montrer(rang);
    return [
        el('div', { class: 'wt-monument__barre' }, precedente, compteur, suivante),
        page,
    ];
}

/**
 * Carnet de voyage : par destination, le lieu (visité ou non), les objets ramassés et des cases « à trouver » ; onglet
 * « Missions n/N » quand le voyage en a (#392 : `missions` = `missionsDuCarnet()`) ; onglet « Monuments n/N » quand
 * ses scènes en ont (#493 : `monuments` = `monumentsDuCarnet()`, `voirSurLaCarte` : voir pagesMonuments()). #685 : `onglet` ouvert
 * d'abord ; `page` : { depart, position, ville } de pagesMonuments() ; `surLue(page)` : page de monument vraiment à l'écran.
 */
export function ouvrirCarnet(carnet, voyage, { garde, pseudoPossible = false, missions = null, monuments = null, voirSurLaCarte = () => null, onglet = 'objets', page = {}, surLue = () => {}, surFermer }) {
    let montre = onglet;
    let courante = null;
    const lire = () => { if (montre === 'monuments' && courante) surLue(courante); };
    const sections = voyage.map((destination) => {
        const visite = carnet.lieux.includes(cleLieu(destination));
        const objets = destination.points.filter((p) => p.type === 'objet');
        const idTitre = `wt-carnet-${destination.rang}`;
        return el('section', { class: 'wt-carnet__destination', 'aria-labelledby': idTitre },
            el('h3', { id: idTitre, class: 'wt-panneau__sous-titre' },
                destination.titre, el('span', { class: 'nv-doux nv-petit' }, ` · ${visite ? 'visité' : 'à visiter'}`)),
            objets.length
                ? el('ul', { class: 'wt-carnet__objets', 'aria-label': `Objets (${compteObjets(carnet, destination)})` }, objets.map((p) => {
                    if (!carnet.objets.includes(cleObjet(destination, p.id))) {
                        return el('li', { class: 'wt-carnet__objet wt-carnet__objet--a-trouver' },
                            el('span', { class: 'wt-carnet__case', 'aria-hidden': 'true' }, '?'), 'À trouver');
                    }
                    return el('li', { class: 'wt-carnet__objet' },
                        el('img', { src: imageObjet(p.donnees), alt: '', width: '80', height: '60' }), p.donnees.nom);
                }))
                : el('p', { class: 'nv-petit nv-doux' }, 'Aucun objet à trouver ici.'));
    });
    let panneau = null;
    panneau = ouvrirPanneau({
        titre: 'Carnet de voyage',
        classe: 'wt-panneau--carnet',
        contenu: [
            // Seule la liste défile (3 destinations de 6 objets) : le titre, les onglets et « Fermer » restent visibles
            ...(missions?.destinations.length || monuments?.total
                ? onglets([
                    { id: 'objets', titre: 'Objets', contenu: sections },
                    missions?.destinations.length ? { id: 'missions', titre: missions.total ? `Missions ${missions.faites}/${missions.total}` : 'Missions', contenu: listeMissions(missions) } : null,
                    monuments?.total
                        ? { id: 'monuments', titre: `Monuments ${monuments.faites}/${monuments.total}`, contenu: pagesMonuments(monuments, voirSurLaCarte, () => panneau.fermer(), { ...page, surPage: (p) => { courante = p; lire(); } }) }
                        : null,
                ].filter(Boolean), onglet, (id) => { montre = id; lire(); })
                : [el('div', { class: 'wt-carnet__liste' }, sections)]),
            garde ? null : el('p', { class: 'nv-petit nv-doux' }, pseudoPossible
                ? 'Un pseudo te sera demandé à ta première mission ou à ton premier objet : ton carnet sera alors gardé.'
                : 'Sans joueur connecté, le carnet n’est pas gardé après cette visite.'),
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Fermer')),
        ],
        surFermer,
    });
    return panneau;
}

/**
 * « Autour de moi » : les points d'intérêt et leur distance, du plus proche au plus loin ; en choisir un fait marcher
 * le personnage jusqu'à lui (`surChoisir(point)`) ; seuls les points à moins de RAYON_AUTOUR m sont proposés
 * (main.js, #488). `marques` (#392, repères de mission, src/logique/missions.js) : le personnage qui confie une mission
 * et le lieu de l'étape en cours sont signalés (les repères 3D sont purement visuels).
 */
export function ouvrirAutour(proches, { marques = null, surChoisir, surFermer }) {
    let panneau = null;
    const mention = (point) => {
        if (marques?.cible === point.id) return 'étape de mission';
        return marques?.offres.has(point.id) ? 'mission à confier' : null;
    };
    const liste = el('ul', { class: 'wt-autour' }, proches.map((point) => el('li', {},
        el('button', {
            type: 'button',
            class: 'nv-bouton wt-autour__point',
            onclick: () => { panneau.fermer(); surChoisir(point); },
        }, el('span', {}, libelle(point), mention(point) ? el('span', { class: 'wt-autour__mission nv-petit' }, ` · ${mention(point)}`) : null),
        el('span', { class: 'nv-doux' }, texteDistance(point.distance))))));
    panneau = ouvrirPanneau({
        titre: 'Autour de moi',
        classe: 'wt-panneau--autour',
        contenu: [
            el('p', { class: 'nv-petit nv-doux' }, proches.length
                ? 'Choisis un lieu : ton personnage y marche seul.'
                : `Personne ni rien à examiner à moins de ${RAYON_AUTOUR} m : explore les environs.`),
            liste,
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Fermer')),
        ],
        surFermer,
    });
    return panneau;
}
