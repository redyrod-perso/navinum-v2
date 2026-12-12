/**
 * Rendu DOM des écrans d'entrée en partie (#426), sans framework : aucune logique ici (voir {@link Entree}).
 *
 * L'élément reçu prend la classe `nv nv-entree` (et `nv-entree--<écran>`) ; il est masqué (`hidden`) quand la partie
 * est commencée. Styles : composant `nv-entree` du thème (`/theme/navinum.css`), variables `--nv-*` uniquement :
 * une colonne en portrait, deux en paysage (téléphone couché). Les noms des joueurs sont insérés comme texte.
 */

const SVG = 'http://www.w3.org/2000/svg';

/** Icônes (tracés 24 × 24, trait de la couleur du texte). */
const ICONES = {
    plus: ['M12 5v14M5 12h14'],
    entrer: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'm10 17 5-5-5-5', 'M15 12H3'],
    seul: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M5 21a7 7 0 0 1 14 0'],
    retour: ['m15 18-6-6 6-6'],
    partager: ['M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'm8.6 13.5 6.8 4M15.4 6.5l-6.8 4'],
    copier: ['M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
    coche: ['M20 6 9 17l-5-5'],
};

export class VueEntree {
    /**
     * @param {HTMLElement} element - Où afficher les écrans (le jeu le place dans sa page)
     * @param {Entree} entree
     */
    constructor(element, entree) {
        this.element = element;
        this.entree = entree;
        this.doc = element.ownerDocument;
        this.ecran = null;
        this.arret = entree.onChange((modele) => this.rendre(modele));
        this.rendre(entree.modele());
    }

    /** @private */
    el(balise, attributs = {}, ...enfants) {
        const el = this.doc.createElement(balise);
        Object.entries(attributs).forEach(([nom, valeur]) => {
            if (valeur === false || valeur === null || valeur === undefined) return;
            if (nom === 'onclick') el.addEventListener('click', valeur);
            else if (nom === 'oninput') el.addEventListener('input', valeur);
            else if (nom === 'onsubmit') el.addEventListener('submit', valeur);
            else el.setAttribute(nom, valeur === true ? '' : String(valeur));
        });
        enfants.flat().forEach((e) => {
            if (e === null || e === undefined || e === false) return;
            el.append(typeof e === 'string' ? this.doc.createTextNode(e) : e);
        });
        return el;
    }

    /** @private */
    icone(nom) {
        const svg = this.doc.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('class', 'nv-entree__icone');
        ICONES[nom].forEach((d) => {
            const p = this.doc.createElementNS(SVG, 'path');
            p.setAttribute('d', d);
            svg.append(p);
        });
        return svg;
    }

    /** @private */
    bouton(cle, classe, action, ...contenu) {
        return this.el('button', { type: 'button', class: classe, 'data-cle': cle, onclick: action }, ...contenu);
    }

    /** Affiche le modèle ; garde le focus sur l'élément équivalent, ou le donne au titre d'un nouvel écran. @private */
    rendre(modele) {
        const actif = this.doc.activeElement;
        const cle = actif && this.element.contains(actif) ? actif.getAttribute('data-cle') : null;
        const ecran = modele.ecran ? `${modele.ecran}${modele.ecran === 'salle' ? (modele.createur ? '-createur' : '-invite') : ''}` : null;
        const change = ecran !== this.ecran;
        this.ecran = ecran;
        // Saisie du code : mise à jour sur place, pour ne pas refermer le clavier du téléphone à chaque caractère
        if (!change && ecran === 'rejoindre' && this.saisie) {
            this.mettreAJourCode(modele);
            return;
        }
        this.saisie = null;

        this.element.className = `nv nv-entree${ecran ? ` nv-entree--${ecran}` : ''}`;
        this.element.hidden = !ecran;
        const contenu = { choix: () => this.choix(modele), rejoindre: () => this.rejoindre(modele), salle: () => this.salle(modele) }[modele.ecran];
        this.element.replaceChildren(...(contenu ? contenu() : []));
        if (!ecran) return;

        const cible = (cle && !change && this.element.querySelector(`[data-cle="${cle}"]`))
            || (change && (this.element.querySelector('[data-cle="code"]') || this.element.querySelector('h1')));
        if (cible && !cible.disabled) cible.focus({ preventScroll: true });
    }

    /** @private */
    erreur(modele) {
        return this.el('p', { class: 'nv-entree__erreur', role: 'alert' }, modele.erreur || '');
    }

    /** @private */
    titre(texte) {
        return this.el('h1', { class: 'nv-entree__titre', tabindex: '-1' }, texte);
    }

    /** Écran 1 : créer, rejoindre, jouer seul. @private */
    choix(m) {
        const e = this.entree;
        const carte = (cle, principal, icone, titre, detail, action) => this.bouton(cle, `nv-entree__choix${principal ? ' nv-entree__choix--principal' : ''}`, action,
            this.el('span', { class: 'nv-entree__choix-icone' }, this.icone(icone)),
            this.el('span', { class: 'nv-entree__choix-texte' },
                this.el('span', { class: 'nv-entree__choix-titre' }, titre),
                this.el('span', { class: 'nv-entree__choix-detail' }, detail)));
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                this.titre('Jouer à plusieurs'),
                this.el('p', { class: 'nv-entree__texte' }, 'Un joueur crée la partie, les autres la rejoignent avec son code ou son lien.')),
            this.el('div', { class: 'nv-entree__col nv-entree__col--choix' },
                carte('creer', true, 'plus', 'Créer une partie', 'Tu reçois un code à partager.', () => e.creer()),
                carte('rejoindre', false, 'entrer', 'Rejoindre une partie', 'Saisis le code à 4 caractères qu\'on t\'a donné.', () => e.choisirRejoindre()),
                m.seul ? carte('seul', false, 'seul', 'Jouer seul', 'Une partie rien que pour toi.', () => e.jouerSeul()) : null,
                this.erreur(m)),
        ];
    }

    /** Cases, message et bouton de la saisie du code, sans toucher au champ s'il porte déjà le code. @private */
    mettreAJourCode(m) {
        this.cases.forEach((c, i) => {
            c.textContent = m.cases[i];
            c.className = `nv-entree__case${i === m.code.length && !m.complet ? ' nv-entree__case--active' : ''}${m.complet && m.erreur ? ' nv-entree__case--erreur' : ''}`;
        });
        if (this.saisie.value !== m.code) this.saisie.value = m.code;
        this.etat.textContent = m.erreur || m.reste;
        this.etat.className = `nv-entree__etat${m.erreur ? ' nv-entree__etat--erreur' : ''}`;
        this.valider.disabled = !m.peutRejoindre;
        if (m.occupe) this.valider.setAttribute('aria-busy', 'true'); else this.valider.removeAttribute('aria-busy');
    }

    /** Écran 3 : saisie du code. @private */
    rejoindre(m) {
        const e = this.entree;
        const cases = m.cases.map(() => this.el('span', { class: 'nv-entree__case', 'aria-hidden': 'true' }));
        const saisie = this.el('input', {
            id: 'nv-entree-code', class: 'nv-entree__saisie', 'data-cle': 'code', maxlength: '8', autocomplete: 'off',
            autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-describedby': 'nv-entree-etat',
            oninput: (ev) => e.saisir(ev.target.value),
        });
        const etat = this.el('p', { id: 'nv-entree-etat', role: 'status' });
        const valider = this.el('button', { type: 'submit', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'valider' }, 'Rejoindre');
        Object.assign(this, { saisie, cases, etat, valider });
        this.mettreAJourCode(m);
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                this.el('div', { class: 'nv-entree__ligne-titre' },
                    this.bouton('retour', 'nv-entree__retour', () => e.retour(), this.icone('retour'), this.el('span', { class: 'nv-lecteur' }, 'Retour')),
                    this.titre('Rejoindre une partie')),
                this.el('p', { class: 'nv-entree__texte' }, 'Saisis le code que t\'a donné la personne qui a créé la partie. Tu as reçu un lien ? Ouvre-le : tu entres directement.'),
                this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Lettres et chiffres, sans O ni I : impossible de les confondre avec 0 et 1.')),
            this.el('form', { class: 'nv-entree__col nv-entree__col--code', novalidate: true, onsubmit: (ev) => { ev.preventDefault(); e.rejoindre(); } },
                this.el('label', { class: 'nv-entree__libelle', for: 'nv-entree-code' }, 'Code de la partie'),
                this.el('div', { class: 'nv-entree__cases' }, ...cases, saisie),
                etat,
                valider),
        ];
    }

    /** Liste des joueurs et places libres. @private */
    joueurs(m) {
        const lignes = m.joueurs.map(j => this.el('li', { class: `nv-entree__joueur${j.moi ? ' nv-entree__joueur--moi' : ''}`, style: `--nv-entree-couleur: var(--nv-joueur-${(j.rang % 6) + 1})` },
            this.el('span', { class: 'nv-entree__pastille', 'aria-hidden': 'true' }, j.initiale),
            this.el('span', { class: 'nv-entree__joueur-texte' },
                this.el('span', { class: 'nv-entree__joueur-nom' }, j.nom),
                this.el('span', { class: 'nv-entree__joueur-etat' }, j.etat))));
        if (m.placesLibres) lignes.push(this.el('li', { class: 'nv-entree__libres' }, m.placesLibres > 1 ? `${m.placesLibres} places libres` : '1 place libre'));
        return this.el('section', { class: 'nv-entree__joueurs', 'aria-labelledby': 'nv-entree-joueurs' },
            this.el('h2', { id: 'nv-entree-joueurs', class: 'nv-entree__sous-titre' }, 'Joueurs ', this.el('span', { class: 'nv-entree__compte' }, m.compte)),
            this.el('ul', { class: 'nv-entree__liste' }, ...lignes));
    }

    /** Écrans 2 (créateur) et 7 (invité) : salle d'attente. @private */
    salle(m) {
        const e = this.entree;
        if (!m.createur) {
            return [
                this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                    m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                    this.titre(m.hote ? `Partie de ${m.hote}` : 'Partie'),
                    this.el('div', { class: 'nv-entree__statut', role: 'status' },
                        this.el('span', { class: 'nv-entree__statut-icone' }, this.icone('coche')),
                        this.el('p', { class: 'nv-entree__statut-titre' }, 'Tu es dans la partie'),
                        this.el('p', { class: 'nv-entree__texte' }, `${m.hote || 'Le créateur'} la lancera quand tout le monde sera là. Garde cet écran ouvert.`),
                        this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Code ', this.el('span', { class: 'nv-entree__code-petit' }, m.code || '')))),
                this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' },
                    this.joueurs(m),
                    this.erreur(m),
                    this.bouton('quitter', 'nv-bouton nv-entree__action nv-entree__quitter', () => e.quitter(), 'Quitter la partie')),
            ];
        }
        const code = m.code || '';
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                this.el('div', { class: 'nv-entree__ligne-titre' },
                    this.bouton('quitter', 'nv-entree__retour', () => e.quitter(), this.icone('retour'), this.el('span', { class: 'nv-lecteur' }, 'Quitter la partie')),
                    this.titre('Ta partie'),
                    m.jeu ? this.el('span', { class: 'nv-entree__jeu nv-entree__jeu--droite' }, m.jeu) : null),
                this.el('section', { class: 'nv-entree__carte-code', 'aria-labelledby': 'nv-entree-titre-code' },
                    this.el('h2', { id: 'nv-entree-titre-code', class: 'nv-entree__libelle' }, 'Code de la partie'),
                    this.el('p', { class: 'nv-entree__code', 'aria-label': code.split('').join(' ') }, code),
                    this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Les autres touchent « Rejoindre une partie » et saisissent ce code, ou ouvrent ton lien.'),
                    this.el('div', { class: 'nv-entree__partage' },
                        m.partage ? this.bouton('partager', 'nv-bouton nv-bouton--principal nv-entree__action', () => e.partager(), this.icone('partager'), 'Partager') : null,
                        this.bouton('copier', 'nv-bouton nv-entree__action', () => e.copier(), this.icone(m.copie ? 'coche' : 'copier'), m.copie ? 'Lien copié' : 'Copier le lien')),
                    this.el('p', { class: 'nv-entree__message', role: 'status' }, m.message || ''))),
            this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' },
                this.joueurs(m),
                this.el('div', { class: 'nv-entree__lancer' },
                    this.erreur(m),
                    this.el('button', { type: 'button', class: 'nv-bouton nv-entree__action nv-entree__bouton-lancer', 'data-cle': 'lancer', disabled: !m.peutLancer, 'aria-busy': m.occupe ? 'true' : null, onclick: () => e.lancer() }, 'Lancer la partie'),
                    this.el('p', { class: 'nv-entree__aide' }, m.aideLancer))),
        ];
    }

    /** Retire l'affichage (l'élément reste, vide et masqué). */
    detruire() {
        if (this.arret) this.arret();
        this.element.replaceChildren();
        this.element.hidden = true;
    }
}

export default VueEntree;
