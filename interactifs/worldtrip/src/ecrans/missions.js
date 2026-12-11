/*
 * Panneaux des missions (#392) : mission confiée par un PNJ, étape (quiz ou dialogue) et mission réussie. Les textes
 * viennent de la configuration revérifiée (src/logique/missions.js) ou du serveur (explications, indices) : toujours
 * en textContent (affichage/dom.js). Les réponses sont jugées par le serveur : le panneau attend son verdict, une
 * réponse fausse est grisée (« déjà essayé ») et le personnage réagit ; on réessaie ou on demande un indice.
 */
import { el } from '../affichage/dom.js';
import { libelle } from './interactions.js';
import { ouvrirPanneau } from './panneau.js';

/**
 * Mission confiée : « Nouvelle mission », titre, introduction du PNJ, consignes des étapes ; « Accepter » et « Plus
 * tard ». `bloque` : raison de ne pas pouvoir l'accepter (autre mission en cours, pas de joueur connecté), affichée à
 * la place du bouton. `surAccepter()` est appelé après la fermeture du panneau.
 */
export function ouvrirMission(point, mission, { bloque = null, surAccepter, surFermer }) {
    let accepte = false;
    let panneau = null;
    const idIntro = 'wt-mission-intro';
    const accepter = bloque ? null : el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { accepte = true; panneau.fermer(); },
    }, 'Accepter');
    panneau = ouvrirPanneau({
        titre: 'Nouvelle mission',
        classe: 'wt-panneau--mission wt-panneau--defile',
        decrit: idIntro,
        // Les textes défilent seuls (introduction longue, 5 étapes) : les boutons restent visibles
        contenu: [
            el('div', { class: 'wt-defile' },
                el('h3', { class: 'wt-panneau__sous-titre' }, mission.titre),
                el('p', { id: idIntro, class: 'wt-dialogue__replique' }, el('strong', {}, `${point.donnees.nom} : `), mission.introduction),
                el('ol', { class: 'wt-mission__etapes', 'aria-label': `Étapes (${mission.etapes.length})` },
                    mission.etapes.map((e) => el('li', {}, e.consigne))),
                bloque ? el('p', { class: 'nv-alerte' }, bloque) : null),
            el('div', { class: 'wt-panneau__actions' },
                accepter,
                el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, bloque ? 'Fermer' : 'Plus tard')),
        ],
        focus: accepter ?? undefined,
        surFermer: () => {
            surFermer();
            if (accepte) surAccepter();
        },
    });
    return panneau;
}

/**
 * Étape en cours, au point où elle se joue : la question (quiz) ou la réplique du PNJ (dialogue), les choix, les
 * indices déjà révélés et le bouton « Indice ». `essais` : numéros des choix déjà essayés (grisés). Appels au serveur :
 * `repondre(numero)` → { juste, explication } et `demanderIndice()` → { texte, reste } ou null (plus d'indice) ; une
 * erreur (réseau) est dite dans le panneau, sans rien perdre. Étape réussie : le panneau montre l'explication et
 * « Étape suivante » (ou « Terminer la mission »), qui le ferme. `pnj` : le point du personnage de la mission (sa
 * réaction à une réponse fausse).
 */
export function ouvrirEtape(point, mission, rang, { pnj, essais, indices, repondre, demanderIndice, surFermer }) {
    const etape = mission.etapes[rang];
    const nomPnj = pnj.donnees.nom;
    const idTexte = 'wt-etape-texte';
    const derniere = rang === mission.etapes.length - 1;
    let fini = false;
    let indiceSuivant = null; // texte du bouton : « Indice », puis « Indice (2/3) »
    const texte = etape.type === 'dialogue' && point.type === 'pnj'
        ? el('p', { id: idTexte, class: 'wt-dialogue__replique' }, el('strong', {}, `${point.donnees.nom} : `), etape.texte)
        : el('p', { id: idTexte, class: 'wt-etape__question' }, etape.texte);
    // Verdicts, réactions et erreurs : lus par les lecteurs d'écran (la zone #annonce est inerte sous un <dialog>)
    const statut = el('div', { class: 'wt-etape__statut', role: 'status' });
    const listeIndices = el('ul', { class: 'wt-etape__indices', 'aria-label': 'Indices' });
    const encart = el('div', { class: 'wt-etape__encart', hidden: true }, el('p', { class: 'wt-etape__encart-titre nv-petit' }, 'Indices'), listeIndices);
    const ajouterIndice = (t) => {
        listeIndices.append(el('li', {}, t));
        encart.hidden = false;
    };
    indices.forEach(ajouterIndice);
    const boutonIndice = el('button', { type: 'button', class: 'nv-bouton wt-etape__indice', onclick: () => indice() }, 'Indice');
    const choix = el('div', { class: 'wt-dialogue__choix wt-etape__choix' });
    const actions = el('div', { class: 'wt-panneau__actions' },
        boutonIndice,
        el('button', { type: 'button', class: 'nv-bouton', onclick: () => panneau.fermer() }, 'Plus tard'));
    const occupe = (oui) => {
        for (const b of [...choix.querySelectorAll('button'), boutonIndice]) {
            if (oui) b.setAttribute('aria-disabled', 'true');
            else b.removeAttribute('aria-disabled');
        }
    };
    const enAttente = () => boutonIndice.getAttribute('aria-disabled') === 'true';

    const griser = (bouton) => {
        bouton.disabled = true;
        bouton.classList.add('wt-etape__essaye');
        bouton.append(el('span', { class: 'nv-petit' }, ' · déjà essayé'));
    };
    const boutons = etape.choix.map((c, i) => {
        const b = el('button', { type: 'button', class: 'nv-bouton', onclick: () => choisir(i + 1, b) }, c.texte);
        if (essais.includes(i + 1)) griser(b);
        return b;
    });
    choix.append(...boutons);

    async function choisir(numero, bouton) {
        if (fini || enAttente() || bouton.disabled) return;
        occupe(true);
        statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Vérification…'));
        try {
            const { juste, explication } = await repondre(numero);
            if (!juste) {
                griser(bouton);
                const reaction = etape.choix[numero - 1].reaction || 'Hmm, non… Essaie encore !';
                statut.replaceChildren(
                    el('p', { class: 'wt-dialogue__joueur' }, el('span', { class: 'nv-doux' }, 'Vous : '), etape.choix[numero - 1].texte),
                    el('p', { class: 'wt-dialogue__replique' }, el('strong', {}, `${nomPnj} : `), reaction));
                occupe(false);
                (boutons.find((b) => !b.disabled) ?? boutonIndice).focus();
                return;
            }
            fini = true;
            const continuer = el('button', {
                type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer(),
            }, derniere ? 'Terminer la mission' : 'Étape suivante');
            statut.replaceChildren(...[
                el('p', { class: 'wt-etape__bravo' }, `Bonne réponse : ${etape.choix[numero - 1].texte}`),
                explication ? el('div', { class: 'wt-etape__savais' },
                    el('p', { class: 'wt-etape__encart-titre nv-petit' }, 'Le savais-tu ?'), el('p', {}, explication)) : null,
            ].filter(Boolean));
            choix.replaceChildren();
            actions.replaceChildren(continuer);
            continuer.focus();
        } catch (e) {
            console.warn(e);
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Réponse non envoyée (connexion ?). Réessayez.'));
            occupe(false);
        }
    }

    async function indice() {
        if (fini || enAttente() || boutonIndice.disabled) return;
        occupe(true);
        try {
            const r = await demanderIndice();
            occupe(false);
            if (!r) {
                boutonIndice.disabled = true;
                boutonIndice.textContent = 'Plus d’indice';
                statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Pas d’autre indice pour cette étape.'));
                return;
            }
            ajouterIndice(r.texte);
            // L'encart le montre ; la zone de statut le fait lire
            statut.replaceChildren(el('p', { class: 'nv-lecteur' }, `Indice : ${r.texte}`));
            const vus = listeIndices.children.length;
            indiceSuivant = r.reste > 0 ? `Indice (${vus + 1}/${vus + r.reste})` : null;
            boutonIndice.disabled = !indiceSuivant;
            boutonIndice.textContent = indiceSuivant ?? 'Plus d’indice';
        } catch (e) {
            console.warn(e);
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Indice non reçu (connexion ?). Réessayez.'));
            occupe(false);
        }
    }

    const panneau = ouvrirPanneau({
        titre: libelle(point),
        classe: 'wt-panneau--etape',
        decrit: idTexte,
        // Deux colonnes en paysage court (styles.css) : les textes à gauche (qui défilent seuls), les commandes à droite
        contenu: [
            el('div', { class: 'wt-etape__textes' },
                el('p', { class: 'wt-etape__titre nv-petit' },
                    el('strong', {}, mission.titre), ` · Étape ${rang + 1}/${mission.etapes.length} · ${etape.consigne}`),
                texte,
                encart,
                statut),
            el('div', { class: 'wt-etape__commandes' }, choix, actions),
        ],
        focus: boutons.find((b) => !b.disabled) ?? boutonIndice,
        surFermer,
    });
    return panneau;
}

/** Message simple (mission impossible à commencer…) avec « Fermer ». */
export function ouvrirMessage(titre, texte, { surFermer }) {
    let panneau = null;
    panneau = ouvrirPanneau({
        titre,
        contenu: [
            el('p', { id: 'wt-message' }, texte),
            el('div', { class: 'wt-panneau__actions' },
                el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer() }, 'Fermer')),
        ],
        decrit: 'wt-message',
        surFermer,
    });
    return panneau;
}

/**
 * Mission réussie : conclusion du PNJ, « Le savais-tu ? » (explications révélées), « n étapes, k indices » et
 * « Continuer le voyage ».
 */
export function ouvrirReussite(mission, pnj, { explications, indices, surFermer }) {
    let panneau = null;
    const continuer = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer(),
    }, 'Continuer le voyage');
    const etapes = mission.etapes.length;
    panneau = ouvrirPanneau({
        titre: 'Mission réussie',
        classe: 'wt-panneau--reussite wt-panneau--defile',
        decrit: 'wt-reussite-bilan',
        contenu: [
            el('div', { class: 'wt-defile' },
                el('h3', { class: 'wt-panneau__sous-titre' }, mission.titre),
                el('p', { id: 'wt-reussite-bilan', class: 'wt-reussite__bilan' },
                    `${etapes} étape${etapes > 1 ? 's' : ''}, ${indices ? `${indices} indice${indices > 1 ? 's' : ''}` : 'sans indice'}`),
                mission.conclusion ? el('p', { class: 'wt-dialogue__replique' }, el('strong', {}, `${pnj.donnees.nom} : `), mission.conclusion) : null,
                explications.length ? el('div', { class: 'wt-etape__savais' },
                    el('p', { class: 'wt-etape__encart-titre nv-petit' }, 'Le savais-tu ?'),
                    el('ul', { class: 'wt-reussite__apprises' }, explications.map((t) => el('li', {}, t)))) : null),
            el('div', { class: 'wt-panneau__actions' }, continuer),
        ],
        focus: continuer,
        surFermer,
    });
    return panneau;
}
