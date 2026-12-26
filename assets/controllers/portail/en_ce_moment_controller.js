import { Controller } from '@hotwired/stimulus';
import { api, estUnCompte, etatPresence, pastille, textesPresence } from '../../portail/navinum.js';
import { resumePresence } from '../../portail/presence.js';

/*
 * Page « En ce moment » (#400) : les visiteurs qui se montrent, pour un compte connecté, filtrés par exposition ;
 * relue quand portail--presence annonce de nouveaux nombres (au plus toutes les 15 s). Sans compte : les nombres et
 * l'invitation à se connecter.
 */
const RELECTURE = 15000;

export default class extends Controller {
    static targets = ['resume', 'liste', 'vide', 'moi', 'moiPastille', 'moiPseudo', 'moiEtat', 'connexion', 'connexionTitre', 'connexionTexte', 'connexionLien', 'creerLien'];
    static values = { lieux: Object };

    connect() {
        this.exposition = '';
        this.visibles = null;
        // Nombres déjà reçus par portail--presence (avant cette page), puis ceux qu'il annonce
        this.nombres = etatPresence().nombres;
        this.lu = 0;
        this.recue = (event) => {
            this.nombres = event.detail.nombres;
            this.resumer();
            this.relire();
        };
        window.addEventListener('portail:presence', this.recue);
        this.resumer();
        const joueur = api.auth.joueur();
        if (!estUnCompte(joueur)) {
            this.connexionTarget.hidden = false;
            if (joueur) {
                this.connexionTitreTarget.textContent = 'Un compte pour jouer avec les autres';
                this.connexionTexteTarget.textContent = 'Les invités ne comptent que dans les nombres. Crée un compte pour voir qui joue en ce moment et être invité à une partie.';
                this.creerLienTarget.hidden = false;
                this.connexionLienTarget.classList.remove('nv-bouton--principal');
            }
            return;
        }
        this.afficherMoi(joueur);
        this.relire();
    }

    disconnect() {
        window.removeEventListener('portail:presence', this.recue);
        clearTimeout(this.minuterie);
    }

    filtrer(event) {
        this.exposition = event.currentTarget.dataset.exposition;
        this.element.querySelectorAll('.portail-filtre').forEach((b) => b.setAttribute('aria-pressed', String(b === event.currentTarget)));
        this.visibles = null; // liste de l'autre lieu : le nombre seul jusqu'à la relecture, et toujours sans compte
        this.resumer();
        this.lu = 0;
        clearTimeout(this.minuterie);
        this.minuterie = null;
        this.relire();
    }

    /** Relit la liste, pas plus d'une fois toutes les 15 s (sauf changement de filtre). */
    relire() {
        if (!estUnCompte() || this.minuterie) return;
        this.minuterie = setTimeout(async () => {
            this.minuterie = null;
            this.lu = Date.now();
            try {
                this.visibles = await api.presence.visibles({ exposition: this.exposition || undefined });
                this.afficher();
            } catch (error) {
                this.resumeTarget.textContent = window.NavinumAPI.erreurs.decrire(error).message;
            }
        }, Math.max(0, this.lu + RELECTURE - Date.now()));
    }

    /** « 27 joueurs ici. 7 se montrent aux autres… » */
    resumer() {
        const mode = this.lieuxValue.modes?.[this.exposition]; // tout le musée : celui du portail
        const n = this.exposition ? this.nombres?.expositions[this.exposition] || 0 : this.nombres?.musee;
        this.resumeTarget.textContent = this.nombres?.disponible
            ? resumePresence(textesPresence(mode), this.exposition ? 'exposition' : 'musee', n, this.visibles?.total)
            : '';
    }

    afficher() {
        this.resumer();
        const { joueurs } = this.visibles;
        this.listeTarget.replaceChildren(...joueurs.map((j) => this.ligne(j)));
        this.videTarget.hidden = joueurs.length > 0;
    }

    ligne(j) {
        const li = document.createElement('li');
        li.className = 'portail-joueur-ligne';
        const texte = document.createElement('span');
        texte.className = 'portail-joueur-texte';
        const pseudo = document.createElement('span');
        pseudo.className = 'portail-joueur-pseudo';
        pseudo.textContent = j.pseudo;
        const lieu = document.createElement('span');
        lieu.className = 'nv-petit nv-doux';
        lieu.textContent = this.lieu(j);
        texte.append(pseudo, lieu);
        const etat = document.createElement('span');
        etat.className = `portail-etat-joueur ${j.enPartie ? 'portail-etat-joueur--partie' : 'portail-etat-joueur--dispo'}`;
        etat.textContent = j.enPartie ? 'En partie' : 'Disponible';
        li.append(pastille(j), texte, etat);
        return li;
    }

    /** « Impressionnistes · nom du jeu » : son exposition, et le jeu de sa partie. */
    lieu(j) {
        const { expositions = {}, interactifs = {} } = this.lieuxValue;
        const expo = (j.expositions || []).map((id) => expositions[id]).find(Boolean) || 'Accueil du musée';
        const jeu = j.enPartie && j.partie ? interactifs[j.partie] : null;
        return jeu ? `${expo} · ${jeu}` : expo;
    }

    async afficherMoi(joueur) {
        this.moiPastilleTarget.replaceWith(pastille(joueur));
        this.moiPseudoTarget.textContent = `Toi, ${joueur.pseudo}`;
        try {
            const profil = await api.auth.profil();
            this.moiEtatTarget.textContent = profil?.montrerAuxAutres ? 'Visible des autres visiteurs' : 'Les autres ne te voient pas';
            this.moiTarget.hidden = false;
        } catch (e) {
            // Sans profil, pas de ligne « Toi »
        }
    }
}
