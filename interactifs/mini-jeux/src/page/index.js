/*
 * Page Navinum d'un mini-jeu joué seul : configuration, joueur, en-tête commun, écran du musée, borne, XP à la réussite, tout par la
 * librairie @navinum/api. Seul endroit du paquet qui connaît Navinum : un jeu qui emploie un mini-jeu comme étape ne l'importe pas.
 */
import { monter } from '../commun/cadre.js';
import '../commun/cadre.css';
import './page.css';

const { NavinumAPI } = window;
const essai = /[?&]debug\b/.test(window.location.search);
const api = new NavinumAPI({ debug: essai });
const app = document.getElementById('app');
/** `poste` : joueur mis en place par l'écran du musée, jamais déconnecté par le jeu. */
const page = { config: null, nom: '', poste: false, jeu: null };
/** Ce que l'interactif a donné à ouvrirLaPage(). */
let interactif = null;

function afficherErreur(erreur) {
    const { titre, message } = NavinumAPI.erreurs.decrire(erreur);
    const p = document.createElement('p');
    p.className = 'nv-alerte nv-alerte--erreur';
    p.setAttribute('role', 'alert');
    p.textContent = `${titre} : ${message}`;
    app.className = '';
    app.replaceChildren(p);
}

/** Borne sans joueur en place : son nom, demandé sur l'écran, n'est pas gardé sur l'appareil. */
function demanderLeNom() {
    page.jeu?.detruire();
    page.jeu = null;
    api.bandeau.ecran({ enPartie: false, retour: null });
    const formulaire = document.createElement('form');
    formulaire.className = 'nv-panneau nv-pile pseudo';
    formulaire.innerHTML = `<h1></h1>
        <label class="nv-champ"><span>Ton nom</span><input class="nv-saisie" name="pseudo" required maxlength="40" autocomplete="off"></label>
        <button class="nv-bouton nv-bouton--principal nv-bouton--large">Jouer</button>`;
    formulaire.querySelector('h1').textContent = page.nom;
    formulaire.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pseudo = formulaire.elements.pseudo.value.trim();
        if (!pseudo) return;
        try {
            await api.boutons.occuper(formulaire.querySelector('button'), () => api.auth.connecter({ pseudo, memoriser: false }), { texte: 'Connexion…' });
            await ouvrirLeJeu();
        } catch (erreur) {
            afficherErreur(erreur);
        }
    });
    app.className = '';
    app.replaceChildren(formulaire);
    formulaire.elements.pseudo.focus();
}

/** Bouton de la carte de fin : là où va le joueur ensuite dépend de l'endroit où il joue. */
function suite() {
    if (page.poste) return { texte: 'Terminer', action: () => api.poste.terminer() };
    if (page.config.modeBorne) return { texte: 'Joueur suivant', action: async () => { await api.auth.deconnecter(); demanderLeNom(); } };
    return { texte: api.bandeau.libelleRetour(), action: () => api.bandeau.retourPortail() };
}

/** Dit au serveur que la partie est finie ; un échec d'envoi ne bloque pas le joueur. */
function terminer(gagne) {
    const [type, details] = gagne ? [interactif.evenement, { [interactif.champ]: page.config[interactif.champ] }] : ['partie.terminee', { reussie: false }];
    return api.gamification.evenement(type, details).catch(() => null);
}

async function ouvrirLeJeu() {
    const { texte, action } = suite();
    app.className = 'en-jeu';
    window.scrollTo(0, 0);
    page.jeu = await monter(app, interactif.jeu, {
        reglages: { ...interactif.reglages(page.config, document.baseURI), titre: page.nom },
        suite: { texte, toujours: true },
        surSuite: () => Promise.resolve(action()).catch(afficherErreur),
        // Jeu où l'on ne perd jamais : « Passer » après deux essais ratés. La partie est finie, sans être réussie
        passerApres: interactif.jeu.sansEchec ? 2 : 0,
        surPasser: () => terminer(false).then(action).catch(afficherErreur),
        // En partie, le retour de l'en-tête ramène à la carte de départ ; ailleurs, à la page du jeu dans le portail
        surEtat: (etat) => api.bandeau.ecran(['jeu', 'pause'].includes(etat)
            ? { enPartie: true, retour: () => page.jeu.accueil() }
            : { enPartie: false, retour: null }),
        // Points fixes (règles du manifeste), une fois par jour (`parJour`) : la page dit seulement que la partie est réussie, sans annoncer de points
        // Perdue aussi, la partie est finie : sans événement, le portail ne saurait pas que le jeu a été joué (#855)
        surFin: ({ gagne }) => { terminer(gagne); },
    });
    if (essai) window.miniJeu = page.jeu;
}

async function demarrer() {
    const { config, interactif: fiche } = await api.configuration.charger();
    page.config = config;
    page.nom = fiche.libelle || interactif.jeu.textes(interactif.jeu.normaliser()).titre;
    document.title = `${page.nom} — Navinum`;
    if (config.bandeau !== false) api.bandeau.afficher({ entete: true });
    else document.documentElement.classList.add('sans-entete');
    api.poste.surFermeture(() => page.jeu?.pause());
    page.poste = Boolean(await api.auth.joueurDeBorne());
    if (config.modeBorne && !page.poste) return demanderLeNom();
    if (!page.poste) await api.auth.exigerJoueur();
    return ouvrirLeJeu();
}

/**
 * @param {object} o
 * @param {object} o.jeu un mini-jeu du paquet, ex. `leverDeRideau`
 * @param {(config: object, base: string) => object} o.reglages configuration de l'admin → réglages du jeu (adresses d'images complètes)
 * @param {string} o.evenement envoyé à chaque partie réussie, déclaré au manifeste, `x-navinum.finDePartie` compris ; perdue : `partie.terminee`
 * @param {string} o.champ champ de la configuration joint à l'événement : ce qui est réussi, compté une fois par jour (`x-navinum.decouvertes`, `parJour`)
 */
export function ouvrirLaPage(o) {
    interactif = o;
    return demarrer().catch(afficherErreur);
}
