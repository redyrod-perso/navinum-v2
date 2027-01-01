/*
 * Panneaux des missions (#392) : mission confiée par un PNJ, étape (quiz, dialogue ou collecte) et mission réussie. Les textes
 * viennent de la configuration revérifiée (src/logique/missions.js) ou du serveur (explications, indices) : toujours
 * en textContent (affichage/dom.js). Les réponses sont jugées par le serveur : le panneau attend son verdict, une
 * réponse fausse est grisée (« déjà essayé ») et le personnage réagit ; on réessaie ou on demande un indice.
 */
import { el } from '../affichage/dom.js';
import { icone } from '../affichage/icones.js';
import { chargerImage } from '../affichage/images.js';
import { teteCompagnon } from './compagnon.js';
import { pastilleJoueur } from './pastille.js';
import { libelle, nomCourt } from './interactions.js';
import { titreDesEtapes } from '../logique/missions.js';
import { PASSER_APRES } from '../logique/mini-jeux.js';
import { deQui } from '../logique/objectif.js';
import { portraitLivre } from '../logique/tutoriel.js';
import { ouvrirPanneau } from './panneau.js';
import { savaisTu } from './savais-tu.js';

/** Visage du personnage (#780) : le portrait livré avec le jeu pour son apparence, par-dessus un symbole (en attendant, ou s'il manque). */
function visage({ apparence }) {
    const rond = el('div', { class: 'wt-parole__visage', 'aria-hidden': 'true' }, icone('personnage'));
    if (!apparence) return rond;
    const image = chargerImage(portraitLivre(apparence));
    // Son propre élément : l'image gardée ne se pose qu'à un endroit, et le personnage peut avoir deux bulles (question, réaction)
    const poser = () => rond.replaceChildren(el('img', { alt: '', src: portraitLivre(apparence) }));
    if (image.etat === 'prete') poser();
    else image.fin.then((la) => { if (la) poser(); });
    return rond;
}

/** Le personnage `point` parle (#780, #783) : son visage, `nom` et `texte` dans une bulle claire ; `id` : celui du texte, pour décrire la fenêtre. */
const parole = (point, nom, texte, id = null) => el('div', { class: 'wt-parole' }, visage(point.donnees),
    el('div', { class: 'wt-parole__bulle' },
        el('p', { class: 'wt-parole__nom' }, nom, el('span', { class: 'sr-only' }, ' : ')),
        el('p', { ...(id ? { id } : {}), class: 'wt-parole__texte' }, texte)));

/**
 * Mission confiée (#780) : « Nouvelle mission » et son titre ; ce que dit le PNJ, dans une bulle claire avec son visage, son nom et son métier ; dans
 * un cadre à part, les étapes à cocher ; « Accepter la mission » (la croix : plus tard). `bloque` : raison de ne pas pouvoir l'accepter (autre mission en cours, pas de joueur connecté), affichée à
 * la place du bouton. `surAccepter()` : le panneau reste ouvert, la suite y glisse (#712) ; `erreur` : la mission n'a pas pu commencer. `texteAccepter` : à plusieurs, « Proposer à
 * l'équipe » (un joueur qui n'est pas le leader). `faites` (#708) : ce qui est déjà fait pour chaque étape (dejaFaitPour()), écrit à côté de sa consigne ;
 * `compagnon` : { nom, phrase } qui le dit, ou null. `dans` : panneau à continuer. Rend { panneau, attendre(texte) } : bouton en attente, et pourquoi.
 */
export function ouvrirMission(point, mission, { bloque = null, texteAccepter = 'Accepter la mission', faites = [], compagnon = null, erreur = null, dans = null, surAccepter, surFermer }) {
    const idIntro = 'wt-mission-intro';
    const accepter = bloque ? null : el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal wt-mission__accepter', onclick: () => { if (accepter.getAttribute('aria-disabled') !== 'true') surAccepter(); },
    }, texteAccepter);
    const statut = el('div', { class: 'wt-mission__statut', role: 'status' }, erreur ? el('p', { class: 'nv-alerte nv-alerte--erreur' }, erreur) : null);
    const panneau = ouvrirPanneau({
        titre: mission.titre,
        surtitre: 'Nouvelle mission',
        classe: 'wt-panneau--mission wt-panneau--defile',
        decrit: idIntro,
        dans,
        annonce: erreur ?? `Nouvelle mission : ${mission.titre}. ${mission.introduction}`,
        // Les textes défilent seuls (introduction longue, 5 étapes) : les boutons restent visibles
        contenu: [
            el('div', { class: 'wt-defile' },
                parole(point, libelle(point), mission.introduction, idIntro),
                el('section', { class: 'wt-mission__cadre', 'aria-labelledby': 'wt-mission-etapes' },
                    el('h3', { id: 'wt-mission-etapes', class: 'wt-mission__combien' }, titreDesEtapes(mission.etapes.length)),
                    el('ol', { class: 'wt-mission__etapes', role: 'list' }, mission.etapes.map((e, i) => el('li', { class: `wt-mission__pas${faites[i] ? ' wt-mission__pas--faite' : ''}` },
                        el('span', { class: 'wt-mission__etat', 'aria-hidden': 'true' }, faites[i] ? icone('coche') : null),
                        el('span', {}, e.consigne, faites[i] ? el('span', { class: 'nv-petit nv-doux' }, faites[i].type === 'objet' ? ' · déjà trouvé' : ' · déjà vu') : null))))),
                compagnon ? el('div', { class: 'wt-etape__lou' }, teteCompagnon('wt-tete--grande'),
                    el('p', { class: 'wt-etape__bulle' }, el('span', { class: 'nv-lecteur' }, `${compagnon.nom} : `), compagnon.phrase)) : null,
                bloque ? el('p', { class: 'nv-alerte' }, bloque) : null),
            accepter ? statut : null,
            accepter ? el('div', { class: 'wt-panneau__actions' }, accepter) : null,
        ],
        focus: accepter ?? undefined,
        surFermer,
    });
    return {
        panneau,
        attendre(texte) {
            accepter?.setAttribute('aria-disabled', 'true');
            statut.replaceChildren(el('p', { class: 'nv-doux' }, texte));
        },
    };
}

/** Image d'un objet donné (collecte) : celle de la médiathèque, sinon le dessin de sa forme. */
const imageObjet = (objet) => objet.image ?? `images/${objet.forme}.svg`;

/**
 * Étape en cours, au point où elle se joue : la question (quiz), la réplique du PNJ (dialogue, collecte), les réponses
 * (`reponses` : src/logique/missions.js `reponsesDeLEtape()` : choix, ou objets portés à donner), les indices déjà
 * révélés et le bouton « Indice ». `essais` : valeurs des réponses déjà essayées (grisées). Appels au serveur :
 * `repondre(valeur)` → { juste, explication } et `demanderIndice()` → { texte, reste } ou null (plus d'indice) ; une
 * erreur (réseau) est dite dans le panneau, sans rien perdre. Étape réussie : le panneau montre l'explication et le bouton de
 * la suite (#712) : `texteSuite()` dit ce qu'il fait (« Question suivante », « J'y vais »…), `surSuite()` le fait. `dans` : panneau à continuer. `pnj` : le point du personnage de la mission (sa
 * réaction à une réponse fausse). Chez un personnage, la question et ses réactions sont dans une bulle claire (#783). Devant un objet, « Lire la fiche »
 * déplie son texte. `consigne()` : celle de l'étape à ce moment (consigneDeLEtape()), sinon celle de la configuration.
 * Collecte : un objet faux est rendu (il reste dans le carnet).
 * Rend { panneau, suivre() (la suite a pu changer), attendre() (elle attend l'état de la partie), resolue({ par, texte, explication }), indices(liste) } : à plusieurs (#406), l'étape réglée par un
 * coéquipier (sa réponse et l'explication s'affichent, comme une bonne réponse) et les indices révélés à l'équipe.
 * `compagnon` (#484) : { nom, cout (d'un indice), parole (dite à l'ouverture, #708 : paroleDeLEtape() de
 * src/logique/objectif.js, la `replique` ou ce qui est déjà fait ; null : rien, à plusieurs #691), reagir(juste) } ou null. Sa tête et sa bulle (zone `role="status"`) en haut du
 * panneau ; « Demander un indice à Lou · −5 XP » remplace « Indice »
 * et l'indice révélé s'affiche dans sa bulle ; après chaque verdict, `reagir(juste)` rend sa phrase (ou null : il se
 * tait), dite après la réaction du personnage.
 * `miniJeu` (#850, étape « mini-jeu ») : { geste (promesse : comment on joue), jouer() (l'ouvre par-dessus la ville → 'gagne', 'passe' ou 'quitte'
 * une fois refermé), perdus() (essais perdus), reussir(), passer() (le disent au serveur → { juste, explication }), arreter() } : « Jouer » à la place
 * des choix et de l'indice ; « Passer et continuer » après PASSER_APRES essais perdus, ou si le jeu ne s'ouvre pas.
 */
export function ouvrirEtape(point, mission, rang, { pnj, reponses, essais, indices, repondre, demanderIndice, texteSuite, surSuite, surFermer, compagnon = null, dans = null, consigne = () => mission.etapes[rang].consigne, miniJeu = null }) {
    const etape = mission.etapes[rang];
    const collecte = etape.type === 'collecte';
    const nomPnj = pnj.donnees.nom;
    const idTexte = 'wt-etape-texte';
    const rangDit = `Étape ${rang + 1} sur ${mission.etapes.length}`;
    let fini = false;
    let continuer = null; // bouton de la suite, une fois l'étape réussie
    let indiceSuivant = null; // texte du bouton : « Indice », puis « Indice (2/3) »
    const texteIndice = (suite = '') => (compagnon ? `Demander un indice à ${compagnon.nom} · ${compagnon.cout}${suite ? ` ${suite}` : ''}` : `Indice${suite ? ` ${suite}` : ''}`);
    // Compagnon : sa tête et sa bulle, lue par les lecteurs d'écran (« Lou : … »)
    const bulle = compagnon ? el('p', { class: 'wt-etape__bulle', role: 'status' }) : null;
    let minuterieLou = null;
    const louDit = (phrase, delai = 0) => {
        if (!bulle || !phrase) return;
        clearTimeout(minuterieLou);
        const montrer = () => bulle.replaceChildren(el('span', { class: 'nv-lecteur' }, `${compagnon.nom} : `), phrase);
        if (delai) minuterieLou = setTimeout(montrer, delai);
        else montrer();
    };
    const enTete = compagnon ? el('div', { class: 'wt-etape__lou' }, teteCompagnon('wt-tete--grande'), bulle) : null;
    const texte = point.type === 'pnj'
        ? parole(point, nomCourt(point), etape.texte, idTexte)
        : el('p', { id: idTexte, class: 'wt-etape__question' }, etape.texte);
    // Étape devant un objet (#575) : sa fiche ne s'ouvre pas tant que l'étape est en cours, son texte est donc ici, replié
    const fiche = point.type === 'objet' && point.donnees.texte
        ? el('details', { class: 'wt-etape__fiche' }, el('summary', {}, 'Lire la fiche'), el('p', {}, point.donnees.texte))
        : null;
    const quoiFaire = el('span', {}, consigne());
    const majConsigne = () => { if (quoiFaire.textContent !== consigne()) quoiFaire.textContent = consigne(); };
    // Verdicts, réactions et erreurs : lus par les lecteurs d'écran (la zone #annonce est inerte sous un <dialog>)
    const statut = el('div', { class: 'wt-etape__statut', role: 'status' });
    const listeIndices = el('ul', { class: 'wt-etape__indices', 'aria-label': 'Indices' });
    const encart = el('div', { class: 'wt-etape__encart', hidden: true }, el('p', { class: 'wt-etape__encart-titre nv-petit' }, 'Indices'), listeIndices);
    const ajouterIndice = (t) => {
        listeIndices.append(el('li', {}, t));
        encart.hidden = false;
    };
    const vusIndices = () => [...listeIndices.children].map((li) => li.textContent);
    indices.forEach(ajouterIndice);
    const boutonIndice = el('button', { type: 'button', class: 'nv-bouton wt-etape__indice', onclick: () => indice() }, texteIndice());
    const choix = el('div', { class: `wt-dialogue__choix wt-etape__choix${collecte ? ' wt-etape__choix--objets' : ''}` });
    const boutonJouer = miniJeu && el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => jouer() }, 'Jouer');
    const boutonPasser = miniJeu && el('button', { type: 'button', class: 'nv-bouton', hidden: miniJeu.perdus() < PASSER_APRES, onclick: () => regler(miniJeu.passer) }, 'Passer et continuer');
    const actions = el('div', { class: 'wt-panneau__actions' }, miniJeu ? [boutonJouer, boutonPasser] : boutonIndice);
    const occupe = (oui) => {
        for (const b of miniJeu ? [boutonJouer, boutonPasser] : [...choix.querySelectorAll('button'), boutonIndice]) {
            if (oui) b.setAttribute('aria-disabled', 'true');
            else b.removeAttribute('aria-disabled');
        }
    };
    const enAttente = () => (boutonJouer ?? boutonIndice).getAttribute('aria-disabled') === 'true';

    const griser = (bouton) => {
        bouton.disabled = true;
        bouton.classList.add('wt-etape__essaye');
        bouton.append(el('span', { class: 'nv-petit' }, ' · déjà essayé'));
    };
    // Collecte : « Donner… » les objets de ce lieu déjà dans le carnet (dessin et nom)
    const boutons = reponses.map((r) => {
        const contenu = r.objet
            ? [el('img', { class: 'wt-etape__objet', src: imageObjet(r.objet), alt: '', width: '48', height: '36' }), el('span', {}, r.texte)]
            : [r.texte];
        const b = el('button', {
            type: 'button', class: r.objet ? 'nv-bouton wt-etape__donne' : 'nv-bouton', onclick: () => choisir(r, b),
        }, ...contenu);
        if (essais.includes(r.valeur)) griser(b);
        return b;
    });
    if (collecte) {
        choix.append(el('p', { class: 'wt-etape__donner nv-petit' }, boutons.length ? 'Donner…' : 'Tu n’as encore aucun objet de ce lieu dans ton carnet : explore, ramasse, puis reviens.'));
    }
    choix.append(...boutons);
    // Comment on joue : lu avant, le jeu commence tout de suite
    const geste = miniJeu && el('p', { class: 'wt-etape__geste nv-petit', hidden: true });
    miniJeu?.geste.then((t) => { geste.textContent = t; geste.hidden = false; }, () => {}); // pas chargé : « Jouer » réessaie et le dit

    /** Téléphone couché : le verdict est sous les textes, qui défilent. */
    const montrerStatut = () => statut.scrollIntoView?.({ block: 'nearest' });

    /** Étape réussie (par moi, ou par un coéquipier) : l'explication et le bouton de la suite. */
    function reussir(bravo, explication, jeuReussi = false) {
        fini = true;
        continuer = el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => { if (continuer.getAttribute('aria-disabled') !== 'true') surSuite(); },
        }, texteSuite());
        statut.replaceChildren(...[
            el('p', { class: 'wt-etape__bravo' }, bravo),
            jeuReussi && etape.miniJeu.apres ? parole(point, nomCourt(point), etape.miniJeu.apres) : null, // le personnage voit le résultat (#851)
            explication ? savaisTu(explication) : null,
        ].filter(Boolean));
        choix.replaceChildren();
        actions.replaceChildren(continuer);
        panneau.garder(); // un double toucher sur la réponse ne saute pas l'explication
        montrerStatut();
        continuer.focus();
    }

    /** Mini-jeu ouvert, joué, puis refermé : gagné ou passé, le serveur le note ; quitté, le panneau attend un nouvel essai. */
    async function jouer() {
        if (fini || enAttente()) return;
        occupe(true);
        statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Ouverture du jeu…'));
        let issue;
        try {
            issue = await miniJeu.jouer();
        } catch (e) {
            console.warn(e);
            occupe(false);
            boutonPasser.hidden = false;
            if (fini) return;
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Le jeu ne s’ouvre pas (connexion ?). Réessaie, ou passe cette étape.'));
            montrerStatut();
            return;
        }
        occupe(false);
        if (fini) { // un coéquipier l'a réglée pendant ce temps
            continuer.focus();
            return;
        }
        if (issue !== 'quitte') {
            await regler(issue === 'gagne' ? miniJeu.reussir : miniJeu.passer);
            return;
        }
        statut.replaceChildren();
        boutonPasser.hidden = miniJeu.perdus() < PASSER_APRES;
        boutonJouer.focus();
    }

    /** Dit au serveur que le mini-jeu est réussi, ou passé ; un envoi perdu se refait sans rejouer. */
    async function regler(envoyer) {
        if (fini || enAttente()) return;
        occupe(true);
        statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Vérification…'));
        try {
            const { juste, explication } = await envoyer();
            if (fini) return;
            reussir(juste ? 'Bravo, c’est réussi !' : 'On continue !', explication, juste);
            louDit(juste ? compagnon?.reagir(true) : 'Pas grave, tu pourras réessayer plus tard.', juste ? 1500 : 0);
        } catch (e) {
            console.warn(e);
            if (fini) return;
            occupe(false);
            const encore = el('button', { type: 'button', class: 'nv-bouton', onclick: () => regler(envoyer) }, 'Renvoyer');
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Résultat non envoyé (connexion ?). Tu n’as pas à rejouer.'), encore);
            montrerStatut();
            encore.focus();
        }
    }

    async function choisir(reponse, bouton) {
        if (fini || enAttente() || bouton.disabled) return;
        occupe(true);
        statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Vérification…'));
        try {
            const { juste, explication } = await repondre(reponse.valeur);
            if (!juste) {
                griser(bouton);
                const reaction = reponse.reaction || 'Hmm, non… Essaie encore !';
                statut.replaceChildren(...[
                    el('p', { class: 'wt-dialogue__joueur' }, el('span', { class: 'nv-doux' }, collecte ? 'Tu donnes : ' : 'Toi : '), reponse.texte),
                    point.type === 'pnj' ? parole(point, nomCourt(point), reaction)
                        : el('p', { class: 'wt-dialogue__replique' }, el('strong', {}, `${nomPnj} : `), reaction),
                    collecte ? el('p', { class: 'nv-petit nv-doux' }, 'L’objet t’est rendu.') : null,
                ].filter(Boolean));
                majConsigne(); // l'objet refusé n'est plus à chercher dans le carnet
                occupe(false);
                montrerStatut();
                (boutons.find((b) => !b.disabled) ?? boutonIndice).focus();
                // Le personnage réagit d'abord, puis le compagnon encourage
                louDit(compagnon?.reagir(false), 1500);
                return;
            }
            reussir(`${collecte ? 'Objet donné' : 'Bonne réponse'} : ${reponse.texte}`, explication);
            louDit(compagnon?.reagir(true), 1500);
        } catch (e) {
            console.warn(e);
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Réponse non envoyée (connexion ?). Réessaie.'));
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
                if (compagnon) louDit('Je n’ai plus d’indice pour cette étape.');
                else statut.replaceChildren(el('p', { class: 'nv-doux' }, 'Pas d’autre indice pour cette étape.'));
                return;
            }
            // À plusieurs, l'état de la partie a pu l'apporter avant la réponse (indices(), ci-dessous)
            if (!vusIndices().includes(r.texte)) ajouterIndice(r.texte);
            // L'encart le garde ; la bulle du compagnon (sinon la zone de statut) le montre et le fait lire
            if (compagnon) louDit(`Indice : ${r.texte}`);
            else statut.replaceChildren(el('p', { class: 'nv-lecteur' }, `Indice : ${r.texte}`));
            const vus = listeIndices.children.length;
            indiceSuivant = r.reste > 0 ? texteIndice(`(${vus + 1}/${vus + r.reste})`) : null;
            boutonIndice.disabled = !indiceSuivant;
            boutonIndice.textContent = indiceSuivant ?? 'Plus d’indice';
        } catch (e) {
            console.warn(e);
            statut.replaceChildren(el('p', { class: 'nv-alerte nv-alerte--erreur' }, 'Indice non reçu (connexion ?). Réessaie.'));
            occupe(false);
        }
    }

    const panneau = ouvrirPanneau({
        titre: libelle(point),
        classe: 'wt-panneau--etape',
        decrit: idTexte,
        dans,
        annonce: `${rangDit}. ${etape.texte}`,
        contenu: [
            el('div', { class: 'wt-etape__textes' },
                el('p', { class: 'wt-etape__titre nv-petit' },
                    el('strong', {}, rangDit), ` · ${mission.titre} · `, quoiFaire),
                enTete,
                texte,
                geste,
                fiche,
                encart,
                statut),
            el('div', { class: 'wt-etape__commandes' }, choix, actions),
        ],
        focus: boutonJouer ?? boutons.find((b) => !b.disabled) ?? boutonIndice,
        surQuitter: () => {
            clearTimeout(minuterieLou);
            miniJeu?.arreter();
        },
        surFermer,
    });
    louDit(compagnon?.parole, 300);
    return {
        panneau,
        suivre() {
            if (!fini) majConsigne();
            if (continuer && continuer.textContent !== texteSuite()) continuer.textContent = texteSuite();
        },
        attendre: () => continuer?.setAttribute('aria-disabled', 'true'),
        resolue({ par, texte: reponse, explication, passee = false, moi = false }) {
            if (fini) return;
            if (miniJeu && moi) { // mon envoi, revenu par l'état de la partie
                reussir(passee ? 'On continue !' : 'Bravo, c’est réussi !', explication, !passee);
                return;
            }
            if (passee) {
                reussir(`${par} a passé l’étape.`, explication);
                return;
            }
            const quoi = collecte ? 'a donné' : 'a répondu';
            reussir(reponse ? `${par} ${quoi} : ${reponse}` : `${par} a réussi l’étape.`, explication, Boolean(miniJeu));
        },
        /** Indices révélés à l'équipe : textes, ou { texte, joueur } (#530 : joueur = coéquipier qui l'a demandé, ou ''). */
        indices(liste) {
            const vus = vusIndices();
            liste.map((i) => (typeof i === 'string' ? { texte: i, joueur: '' } : i)).filter((i) => !vus.includes(i.texte)).forEach((i) => {
                ajouterIndice(i.texte);
                statut.replaceChildren(el('p', { class: 'nv-lecteur' }, `${i.joueur ? `Indice de ${i.joueur}` : 'Indice'} : ${i.texte}`));
            });
        },
    };
}

/** Message simple (mission impossible à commencer…). */
export function ouvrirMessage(titre, texte, { surFermer }) {
    return ouvrirPanneau({
        titre,
        contenu: [el('p', { id: 'wt-message' }, texte)],
        decrit: 'wt-message',
        surFermer,
    });
}

/**
 * Gains d'une mission (XP et médailles rendus par Navinum) : « +45 XP », médailles gagnées. `gains` null (rien de compté) : rien.
 */
function contenuGains(gains, xp) {
    const medailles = Array.isArray(gains?.medailles) ? gains.medailles : [];
    return [
        xp ? el('p', { class: 'wt-reussite__xp' }, `+${xp} XP`) : null,
        medailles.length ? el('ul', { class: 'wt-reussite__medailles', 'aria-label': 'Médailles gagnées' }, medailles.map((m) => el('li', { title: m.description },
            el('span', { class: 'wt-reussite__medaille', 'aria-hidden': 'true' }), el('span', {}, el('span', { class: 'wt-reussite__mot' }, 'Médaille « '), m.libelle, el('span', { class: 'wt-reussite__mot' }, ' »'))))) : null,
    ].filter(Boolean);
}

/** Confettis de la fête : purement visuels, cachés en mouvements réduits (styles.css). */
const confettis = () => el('div', { class: 'wt-fete__confettis', 'aria-hidden': 'true' },
    Array.from({ length: 24 }, (_, i) => el('i', { style: `left: ${(i * 37) % 100}%; animation-delay: ${((i * 0.13) % 1.5).toFixed(2)}s` })));

/**
 * Mission réussie (#769), par-dessus la scène, jusqu'au bouton : bravo à l'équipe (`equipe` : ses joueurs présents, vide en jouant seul), XP et
 * médailles gagnés (arrivent après l'ouverture : `gains(g, xp)` du retour, g = réponse de Navinum ou null), phrase du compagnon, et `suite` = { etiquette,
 * titre, texte } (suiteDeLaMission()). Bravo, gains et compagnon ne défilent jamais (#783). Repliés : conclusion du PNJ, bilan, « Le savais-tu ? » (explications révélées). Mission sobre : les mêmes
 * choses, sans fête. Rend { panneau, gains(g, xp, autre) } ; `autre()` (#712) : ce personnage a une autre mission, « Une autre mission » la
 * montre à la suite. `dans` : panneau à continuer. `bouton` : texte du bouton qui ferme.
 */
export function ouvrirReussite(mission, pnj, { explications, indices, surFermer, compagnon = null, dans = null, equipe = [], suite, bouton = 'En route' }) {
    let panneau = null;
    const { sobre } = mission;
    // Compagnon (#484) : { nom, phrase } (phrase null : il se tait)
    const lou = compagnon ? el('div', { class: 'wt-etape__lou' }, teteCompagnon('wt-tete--grande'),
        el('p', { class: 'wt-etape__bulle', hidden: !compagnon.phrase }, el('span', { class: 'nv-lecteur' }, `${compagnon.nom} : `), compagnon.phrase ?? '')) : null;
    // Lue par les lecteurs d'écran à l'arrivée des gains
    const zoneGains = el('div', { class: 'wt-reussite__gains', role: 'status' }, el('p', { class: 'nv-petit' }, 'Calcul des XP…'));
    const continuer = el('button', {
        type: 'button', class: 'nv-bouton nv-bouton--principal', onclick: () => panneau.fermer(),
    }, bouton);
    const actions = el('div', { class: 'wt-panneau__actions' }, continuer);
    const etapes = mission.etapes.length;
    const titre = sobre ? 'Mission terminée' : 'Mission réussie !';
    const bravo = sobre ? (equipe.length > 1 ? 'Menée ensemble, en équipe' : '') : equipe.length > 1 ? 'Bravo à l’équipe !' : 'Bravo !';
    panneau = ouvrirPanneau({
        titre,
        classe: `wt-panneau--reussite wt-panneau--grand wt-panneau--defile${sobre ? ' wt-panneau--sobre' : ''}`,
        decrit: 'wt-reussite-mission',
        dans,
        annonce: [`${titre.replace(' !', '')} : ${mission.titre}.`, compagnon?.phrase ? `${compagnon.nom} : ${compagnon.phrase}` : '', `${suite.etiquette} : ${suite.titre}.`].filter(Boolean).join(' '),
        contenu: [
            sobre ? null : confettis(),
            el('div', { class: 'wt-fete' },
                el('div', { class: 'wt-fete__gagne' },
                    el('div', { class: 'wt-fete__qui' }, equipe.length > 1 ? el('div', { class: 'wt-fete__equipe', role: 'img', 'aria-label': equipe.map((m) => m.nom).join(', ') }, equipe.map((m) => pastilleJoueur(m, 44))) : null,
                    el('p', { id: 'wt-reussite-mission', class: 'wt-fete__mission' }, bravo ? el('strong', {}, bravo) : null, el('span', {}, mission.titre))),
                    zoneGains,
                    lou),
                el('div', { class: 'wt-defile wt-fete__ensuite' },
                    el('div', { class: 'wt-fete__suite' },
                        el('p', { class: 'nv-petit nv-doux' }, suite.etiquette), el('p', { class: 'wt-fete__prochaine' }, suite.titre), suite.texte ? el('p', { class: 'nv-petit nv-doux' }, suite.texte) : null),
                    el('details', { class: 'wt-fete__appris' },
                        el('summary', {}, mission.conclusion ? `Le mot ${deQui(pnj.donnees.nom)}` : 'Ce que tu as appris'),
                        mission.conclusion ? el('p', {}, mission.conclusion) : null,
                        explications.length ? savaisTu(el('ul', { class: 'wt-reussite__apprises' }, explications.map((t) => el('li', {}, t)))) : null,
                        el('p', { class: 'nv-petit nv-doux' },
                            `${etapes} étape${etapes > 1 ? 's' : ''}, ${indices ? `${indices} indice${indices > 1 ? 's' : ''}` : 'sans indice'}`)))),
            actions,
        ],
        focus: continuer,
        surFermer,
    });
    panneau.garder(); // elle peut arriver sous le doigt, quand un coéquipier finit la mission
    return {
        panneau,
        gains(g, xp, autre = null) {
            zoneGains.replaceChildren(...contenuGains(g, xp));
            if (autre) actions.append(el('button', { type: 'button', class: 'nv-bouton', onclick: autre }, 'Une autre mission'));
        },
    };
}
