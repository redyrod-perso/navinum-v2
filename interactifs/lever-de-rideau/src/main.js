/*
 * « Lever de rideau » (#746) : la page Navinum autour du mini-jeu. Le jeu lui-même (règles, dessin, cartes) est dans
 * @navinum/mini-jeux, partagé sans copie avec les jeux qui l'emploient comme étape ; ici, seulement ce qui parle à Navinum,
 * par la librairie @navinum/api : configuration, joueur, en-tête commun, écran du musée, XP à la réussite.
 */
import { monter } from '@navinum/mini-jeux';
import '@navinum/mini-jeux/cadre.css';
import { leverDeRideau } from '@navinum/mini-jeux/lever-de-rideau';
import './styles.css';
import { reglagesDuJeu } from './reglages.js';

const { NavinumAPI } = window;
const essai = /[?&]debug\b/.test(window.location.search);
const api = new NavinumAPI({ debug: essai });
const app = document.getElementById('app');
/** `poste` : joueur mis en place par l'écran du musée, jamais déconnecté par le jeu. */
const page = { config: null, nom: '', poste: false, jeu: null };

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

async function ouvrirLeJeu() {
    const { texte, action } = suite();
    app.className = 'en-jeu';
    window.scrollTo(0, 0);
    page.jeu = await monter(app, leverDeRideau, {
        reglages: { ...reglagesDuJeu(page.config, document.baseURI), titre: page.nom },
        suite: { texte, toujours: true },
        surSuite: () => Promise.resolve(action()).catch(afficherErreur),
        // En partie, le retour de l'en-tête ramène à la carte de départ ; ailleurs, à la page du jeu dans le portail
        surEtat: (etat) => api.bandeau.ecran(['jeu', 'pause'].includes(etat)
            ? { enPartie: true, retour: () => page.jeu.accueil() }
            : { enPartie: false, retour: null }),
        // Points fixes (règles du manifeste), une fois par lancement : le jeu dit seulement que le spectacle est réussi
        surFin: ({ gagne }) => {
            if (gagne) api.gamification.evenement('spectacle.reussi', { spectacle: page.config.spectacle }).catch(() => null);
        },
    });
    if (essai) window.miniJeu = page.jeu;
}

async function demarrer() {
    const { config, interactif } = await api.configuration.charger();
    page.config = config;
    page.nom = interactif.libelle || 'Lever de rideau';
    document.title = `${page.nom} — Navinum`;
    if (config.bandeau !== false) api.bandeau.afficher({ entete: true });
    else document.documentElement.classList.add('sans-entete');
    api.poste.surFermeture(() => page.jeu?.pause());
    page.poste = Boolean(await api.auth.joueurDeBorne());
    if (config.modeBorne && !page.poste) return demanderLeNom();
    if (!page.poste) await api.auth.exigerJoueur();
    return ouvrirLeJeu();
}

demarrer().catch(afficherErreur);
