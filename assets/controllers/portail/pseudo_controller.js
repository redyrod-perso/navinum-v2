import { Controller } from '@hotwired/stimulus';
import { api } from '../../portail/navinum.js';
import { MAX, PAGES, ajouter, effacer, majuscule, valide } from '../../portail/clavier.js';

/*
 * « Choisis ton pseudo » sur un écran du musée (#5), ouvert par `demanderPseudo()`. Le pseudo s'écrit au clavier de l'écran, dans
 * une zone qui n'est pas un champ : un badge passé devant le lecteur, qui est un clavier, n'y écrit rien.
 */
export default class extends Controller {
    static targets = ['zone', 'compte', 'touches', 'valider', 'erreur', 'page'];

    disconnect() {
        clearTimeout(this.minuterie);
    }

    ouvrir({ detail }) {
        this.demande = detail;
        this.pseudo = '';
        this.occupe(false);
        this.erreurTarget.hidden = true;
        this.montrerPage('lettres');
        this.ecrire();
        clearTimeout(this.minuterie);
        if (detail.delai) this.minuterie = setTimeout(() => this.abandonner(), detail.delai);
        if (!this.element.open) this.element.showModal();
        this.zoneTarget.focus();
    }

    changerPage() {
        this.montrerPage(this.page === 'lettres' ? 'autres' : 'lettres');
        this.ecrire();
    }

    montrerPage(page) {
        this.page = page;
        this.pageTarget.textContent = page === 'lettres' ? 'é 123' : 'ABC';
        this.pageTarget.setAttribute('aria-label', page === 'lettres' ? 'Accents et chiffres' : 'Lettres');
        this.touchesTarget.replaceChildren(...PAGES[page].map((rangee) => {
            const el = document.createElement('div');
            el.className = 'portail-clavier-rangee';
            el.append(...[...rangee].map((c) => Object.assign(document.createElement('button'), { type: 'button', className: 'portail-touche', value: c })));
            return el;
        }));
    }

    taper({ target }) {
        const touche = target.closest('button');
        if (touche) this.changer(ajouter(this.pseudo, touche.value));
    }

    espace() {
        this.changer(ajouter(this.pseudo, ' '));
    }

    effacer() {
        this.changer(effacer(this.pseudo));
    }

    changer(pseudo) {
        if (this.element.getAttribute('aria-busy') === 'true') return;
        this.pseudo = pseudo;
        this.erreurTarget.hidden = true;
        this.ecrire();
    }

    ecrire() {
        const haut = majuscule(this.pseudo);
        this.zoneTarget.textContent = this.pseudo;
        this.compteTarget.textContent = `${[...this.pseudo].length} / ${MAX}`;
        this.validerTarget.disabled = !valide(this.pseudo);
        for (const touche of this.touchesTarget.querySelectorAll('button')) touche.textContent = haut ? touche.value.toLocaleUpperCase('fr') : touche.value;
    }

    async valider() {
        if (this.element.getAttribute('aria-busy') === 'true') return;
        this.occupe(true);
        try {
            if (await this.demande.valider(this.pseudo.trim()) === false) this.fermer();
        } catch (error) {
            this.occupe(false);
            this.erreurTarget.textContent = window.NavinumAPI.erreurs.decrire(error).message;
            this.erreurTarget.hidden = false;
        }
    }

    /** « Annuler », Échap, ou délai passé. */
    abandonner(event) {
        event?.preventDefault();
        if (this.element.getAttribute('aria-busy') === 'true') return;
        if (this.demande.abandonner) this.demande.abandonner();
        else this.fermer();
    }

    fermer() {
        clearTimeout(this.minuterie);
        this.element.close();
    }

    occupe(oui) {
        this.element.setAttribute('aria-busy', String(oui));
        if (oui) api.boutons.marquer(this.validerTarget);
        else api.boutons.liberer(this.validerTarget);
    }
}
