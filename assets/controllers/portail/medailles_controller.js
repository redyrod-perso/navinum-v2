import { dessinerJeton } from '../../portail/jeton.js';
import { api } from '../../portail/navinum.js';
import { PageChemin } from '../../portail/page_chemin.js';
import { compteMedailles, texteJoueur, texteMedaille } from '../../portail/progression.js';

/*
 * « Mon profil » (#603) : le joueur, puis ses médailles le long du chemin, dessiné par PageChemin. Première scène : son avatar
 * et l'XP de son niveau, qui ouvre le panneau des formulaires (portail--profil). Les suivantes : les médailles obtenues, la
 * plus récente d'abord, puis celles à gagner. `#medailles` mène à la première, `#etre-vu` ouvre le panneau à cette rubrique.
 * Sans joueur, portail--profil mène à l'écran de connexion. Session par badge (#5) : pas de panneau, le compte n'est pas ouvert.
 */
/** Avancée possible après la dernière médaille : elle laisse la place au pied de page. */
const SUITE = 0.95;

export default class extends PageChemin {
    static targets = ['attente', 'chemin', 'niveau', 'pseudo', 'xp', 'modele', 'compte', 'lignes', 'modeleLigne', 'panneau', 'modifier'];

    async connect() {
        this.quittee = false;
        this.parBadge = api.auth.joueur()?.portee === 'jeu';
        this.modifierTarget.hidden = this.parBadge;
        this.suivreAncre();
        const progression = await this.lireProgression(); // d'abord : elle reprend la session du joueur
        const medailles = await api.portail.medailles().catch((error) => this.signaler(error));
        const joueur = api.auth.joueur();
        if (!joueur || this.quittee) return;
        const textes = progression && texteJoueur(progression, joueur.anonyme === false);
        this.niveauTarget.textContent = textes?.niveau ?? '';
        this.xpTarget.textContent = textes ? `${textes.xp}. ${medailles ? `${compteMedailles(medailles)}.` : ''}` : '';
        this.portrait = { jeton: null, part: (progression?.niveau.pourcentage ?? 0) / 100 };
        this.scenes = [{ teinte: 'recompense', joueur: this.portrait }];
        this.montrerMedailles(medailles ?? []);
        if (!medailles) this.compteTarget.textContent = 'Tes médailles sont indisponibles pour le moment.'; // illisibles, et non absentes
        this.attenteTarget.hidden = true;
        this.cheminTarget.hidden = false;
        this.demarrer({ genre: 'medaille', suite: SUITE, depart: this.placeNotee() ?? (window.location.hash === '#medailles' ? this.premiereMedaille : null) });
        if (!this.chemin && window.location.hash === '#medailles') this.sceneTargets[this.premiereMedaille].scrollIntoView();
        this.montrerJoueur();
        // Pseudo ou avatar changés dans le panneau : la scène suit
        this.desabonner = api.auth.onChange((change) => { if (change) this.montrerJoueur(); });
    }

    disconnect() {
        this.quittee = true;
        this.desabonner?.();
        super.disconnect();
    }

    /** Rang de la première médaille ; sans médaille, le joueur. */
    get premiereMedaille() {
        return Math.min(1, this.scenes.length - 1);
    }

    montrerMedailles(medailles) {
        this.sceneTargets.slice(1).forEach((el) => el.remove());
        this.lignesTarget.replaceChildren();
        this.compteTarget.textContent = compteMedailles(medailles);
        for (const medaille of medailles) {
            const { obtenue, image } = medaille;
            const textes = texteMedaille(medaille);
            this.cheminTarget.append(this.remplir(this.modeleTarget, textes, obtenue));
            const lieu = textes.lieu && `${textes.lieu} : `;
            this.lignesTarget.append(this.remplir(this.modeleLigneTarget, { ...textes, texte: lieu + textes.texte }, obtenue));
            this.scenes.push({ teinte: obtenue ? 'recompense' : 'doux', medaille: { image, obtenue } });
        }
        if (medailles.length) this.sceneTargets[1].id = 'medailles';
    }

    /** Copie d'un modèle ; un champ vide n'est pas montré. */
    remplir(modele, textes, obtenue) {
        const el = modele.content.firstElementChild.cloneNode(true);
        el.classList.toggle('portail-medaille--obtenue', obtenue);
        for (const champ of el.querySelectorAll('[data-champ]')) {
            champ.textContent = textes[champ.dataset.champ];
            champ.hidden = !champ.textContent;
        }
        return el;
    }

    /** Ici l'avatar est dans sa scène ; il n'avance pas sur le chemin. */
    async montrerJoueur() {
        const joueur = api.auth.joueur();
        if (!joueur) return;
        this.pseudoTarget.textContent = joueur.pseudo;
        if (!this.chemin) return; // sans le dessin, la liste suffit
        this.portrait.jeton = await dessinerJeton(joueur);
        this.chemin?.demander();
    }

    /** Scène touchée : le joueur ouvre son panneau, une médaille tourne sur elle-même. */
    ouvrirScene(rang) {
        if (rang === 0) this.ouvrirPanneau();
        else this.chemin.tourner(rang);
    }

    /** `/profil#medailles` et `/profil#etre-vu`, à l'arrivée ou par un lien de la page. */
    suivreAncre({ type } = {}) {
        const { hash } = window.location;
        if (hash === '#etre-vu') {
            this.ouvrirPanneau();
            if (this.parBadge) return;
            const rubrique = document.getElementById('etre-vu');
            rubrique.open = true;
            rubrique.scrollIntoView({ block: 'start' });
        } else if (hash === '#medailles' && type) {
            this.chemin?.allerAScene(this.premiereMedaille);
        }
    }

    choisirDansLaListe({ currentTarget }) {
        const rang = 1 + [...this.lignesTarget.children].findIndex((el) => el.contains(currentTarget));
        this.fermerListe();
        if (this.chemin) this.chemin.allerAScene(rang);
        else this.sceneTargets[rang].scrollIntoView({ block: 'center' });
    }

    ouvrirPanneau() {
        if (!this.parBadge && !this.panneauTarget.open) this.panneauTarget.showModal();
    }

    fermerPanneau() {
        this.panneauTarget.close();
    }

    clicFondPanneau(event) {
        if (event.target === this.panneauTarget) this.fermerPanneau();
    }

    /** Médailles illisibles (réseau) : le profil reste, avec un message. */
    signaler(error) {
        const { titre, message } = window.NavinumAPI.erreurs.decrire(error);
        this.erreurTarget.textContent = `${titre} : ${message}`;
        this.erreurTarget.hidden = false;
        return null;
    }
}
