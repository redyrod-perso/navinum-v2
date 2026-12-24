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
    inviter: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M19 8v6M22 11h-6'],
    loupe: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
    horloge: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
    fermer: ['M18 6 6 18M6 6l12 12'],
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
            else if (nom === 'onchange') el.addEventListener('change', valeur);
            else if (nom === 'onkeydown') el.addEventListener('keydown', valeur);
            else if (nom === 'checked') el.checked = Boolean(valeur);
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
        const suite = { salle: modele.createur ? '-createur' : '-invite', inviter: `-${modele.mode}`, invitation: `-${modele.invitation && modele.invitation.id}` }[modele.ecran] || '';
        const ecran = modele.ecran ? `${modele.ecran}${suite}` : null;
        const change = ecran !== this.ecran;
        this.ecran = ecran;
        // Saisie du code ou d'un pseudo : mise à jour sur place, pour ne pas refermer le clavier du téléphone à chaque
        // caractère ; décompte d'une invitation : seul le texte change
        if (!change && ecran === 'rejoindre' && this.saisie) {
            this.mettreAJourCode(modele);
            return;
        }
        if (!change && ecran === 'inviter-recherche' && this.champ) {
            this.mettreAJourRecherche(modele, cle);
            return;
        }
        const etatDialogue = `${modele.occupe}|${modele.erreur}`;
        if (!change && modele.ecran === 'invitation' && this.compteur && etatDialogue === this.etatDialogue) {
            this.compteur.textContent = modele.invitation.restant;
            return;
        }
        this.etatDialogue = etatDialogue;
        Object.assign(this, { saisie: null, champ: null, compteur: null });

        this.element.className = `nv nv-entree${modele.ecran ? ` nv-entree--${modele.ecran}` : ''}${modele.ecran === 'salle' ? ` nv-entree--${ecran}` : ''}`;
        this.element.hidden = !ecran;
        const contenu = {
            ailleurs: () => this.ailleurs(modele),
            reprise: () => this.reprise(modele),
            choix: () => this.choix(modele),
            rejoindre: () => this.rejoindre(modele),
            salle: () => this.salle(modele),
            inviter: () => this.inviter(modele),
            invitation: () => this.invitation(modele),
        }[modele.ecran];
        this.element.replaceChildren(...(contenu ? contenu() : []));
        if (!ecran) return;

        const cible = (cle && !change && this.element.querySelector(`[data-cle="${cle}"]`))
            || (change && (this.element.querySelector('[data-focus]') || this.element.querySelector('[data-cle="code"]') || this.element.querySelector('h1')));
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

    /** Grand bouton d'un choix (icône, titre, détail). @private */
    carte(cle, principal, icone, titre, detail, action, occupe = false) {
        return this.el('button', {
            type: 'button', class: `nv-entree__choix${principal ? ' nv-entree__choix--principal' : ''}`, 'data-cle': cle,
            'aria-busy': occupe ? 'true' : null, onclick: action,
        },
        this.el('span', { class: 'nv-entree__choix-icone' }, this.icone(icone)),
        this.el('span', { class: 'nv-entree__choix-texte' },
            this.el('span', { class: 'nv-entree__choix-titre' }, titre),
            this.el('span', { class: 'nv-entree__choix-detail' }, detail)));
    }

    /** Écran 0 (#540) : jeu déjà ouvert dans un autre onglet : « Jouer dans cet onglet ». @private */
    ailleurs(m) {
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                this.titre('Le jeu est ouvert dans un autre onglet'),
                this.el('p', { class: 'nv-entree__texte' }, 'Tu joues déjà dans un autre onglet de ce navigateur. Continue là-bas, ou joue ici : l\'autre onglet s\'arrête.')),
            this.el('div', { class: 'nv-entree__col nv-entree__col--choix' },
                this.carte('ici', true, 'entrer', 'Jouer dans cet onglet', 'Tu reprends ta partie ici, à ta place.', () => this.entree.jouerIci(), m.occupe),
                this.erreur(m)),
        ];
    }

    /** Écran 0 (#540) : partie gardée, pas reprise en silence : « Reprendre » ou « Nouvelle partie ». @private */
    reprise(m) {
        const e = this.entree;
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                this.titre('Une partie t\'attend'),
                this.el('p', { class: 'nv-entree__texte' }, `Tu as quitté la partie ${m.code} ${m.depuis}. Tu peux y revenir ou en commencer une autre.`)),
            this.el('div', { class: 'nv-entree__col nv-entree__col--choix' },
                this.carte('reprendre', true, 'entrer', 'Reprendre', `Retour dans la partie ${m.code}, à ta place.`, () => e.reprendre(), m.occupe),
                this.carte('nouvelle', false, 'plus', 'Nouvelle partie', 'Tu quittes l\'ancienne partie et choisis comment jouer.', () => e.nouvellePartie()),
                this.erreur(m)),
        ];
    }

    /** Écran 1 : créer, rejoindre, jouer seul. @private */
    choix(m) {
        const e = this.entree;
        const carte = (...args) => this.carte(...args);
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                this.titre('Jouer à plusieurs'),
                this.el('p', { class: 'nv-entree__texte' }, 'Un joueur crée la partie, les autres la rejoignent avec son code ou son lien.'),
                this.recues(m)),
            this.el('div', { class: 'nv-entree__col nv-entree__col--choix' },
                carte('creer', true, 'plus', 'Créer une partie', 'Tu reçois un code à partager.', () => e.creer()),
                carte('rejoindre', false, 'entrer', 'Rejoindre une partie', 'Saisis le code à 4 caractères qu\'on t\'a donné.', () => e.choisirRejoindre()),
                m.seul ? carte('seul', false, 'seul', 'Jouer seul', 'Une partie rien que pour toi.', () => e.jouerSeul()) : null,
                this.erreur(m),
                m.message ? this.el('p', { class: 'nv-entree__message', role: 'status' }, m.message) : null),
        ];
    }

    /** Invitations reçues (#426), sur l'écran du choix. @private */
    recues(m) {
        if (!m.invitations || m.invitations.length === 0) return null;
        const e = this.entree;
        return this.el('section', { class: 'nv-entree__recues', 'aria-labelledby': 'nv-entree-recues' },
            this.el('h2', { id: 'nv-entree-recues', class: 'nv-entree__libelle' }, 'Invitations reçues'),
            this.el('ul', { class: 'nv-entree__liste' }, ...m.invitations.map((i, rang) => this.el('li', { class: 'nv-entree__recue', style: `--nv-entree-couleur: var(--nv-joueur-${(rang % 6) + 1})` },
                this.el('span', { class: 'nv-entree__pastille', 'aria-hidden': 'true' }, i.initiale),
                this.el('span', { class: 'nv-entree__joueur-texte' },
                    this.el('span', { class: 'nv-entree__joueur-nom' }, `${i.de} t'invite`),
                    this.el('span', { class: 'nv-entree__joueur-etat' }, `${[i.jeu, i.etape].filter(Boolean).map((t) => `${t} · `).join('')}expire dans ${i.expireDans}`)),
                this.bouton(`voir-${i.id}`, 'nv-bouton nv-entree__voir', () => e.voirInvitation(i.id), 'Voir', this.el('span', { class: 'nv-lecteur' }, ` l'invitation de ${i.de}`))))));
    }

    /** Écran 6 : invitation reçue, par-dessus le choix. @private */
    invitation(m) {
        const e = this.entree;
        const i = m.invitation;
        const fond = this.choix({ ...m, erreur: null }).map((col) => {
            col.setAttribute('inert', '');
            col.setAttribute('aria-hidden', 'true');
            return col;
        });
        this.compteur = this.el('span', {}, i.restant);
        const dialogue = this.el('section', {
            class: 'nv-entree__dialogue', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-entree-titre-invitation',
            onkeydown: (ev) => { if (ev.key === 'Escape') e.fermerInvitation(); },
        },
        this.el('div', { class: 'nv-entree__invitation-tete' },
            this.el('span', { class: 'nv-entree__pastille nv-entree__pastille--grande', 'aria-hidden': 'true' }, i.initiale),
            this.el('div', { class: 'nv-entree__invitation-titre' },
                this.el('h2', { id: 'nv-entree-titre-invitation', class: 'nv-entree__titre' }, `${i.de} t'invite à jouer`),
                this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Invitation envoyée depuis la liste des joueurs disponibles.'))),
        this.el('div', { class: 'nv-entree__invitation-partie' },
            this.el('span', { class: 'nv-entree__choix-icone', 'aria-hidden': 'true' }, this.icone('inviter')),
            this.el('span', { class: 'nv-entree__joueur-texte' },
                i.jeu ? this.el('span', { class: 'nv-entree__joueur-nom' }, i.jeu) : null,
                i.etape ? this.el('span', { class: 'nv-entree__joueur-etat' }, i.etape) : null,
                this.el('span', { class: 'nv-entree__joueur-etat' }, i.detail)),
            this.el('span', { class: 'nv-entree__initiales', 'aria-hidden': 'true' },
                ...i.initiales.map((x, rang) => this.el('span', { class: 'nv-entree__pastille', style: `--nv-entree-couleur: var(--nv-joueur-${(rang % 6) + 1})` }, x)))),
        this.el('p', { class: 'nv-entree__expire' }, this.icone('horloge'), this.compteur),
        this.erreur(m),
        this.el('div', { class: 'nv-entree__reponses' },
            this.bouton('refuser', 'nv-bouton nv-entree__action', () => e.refuserInvitation(i.id), 'Refuser'),
            this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'accepter', 'data-focus': true, 'aria-busy': m.occupe ? 'true' : null, onclick: () => e.accepterInvitation(i.id) }, 'Accepter')),
        this.bouton('plus-disponible', 'nv-entree__lien', () => e.plusDisponible(i.id), 'Ne plus me montrer disponible'),
        this.bouton('fermer-invitation', 'nv-entree__fermer', () => e.fermerInvitation(), this.icone('fermer'), this.el('span', { class: 'nv-lecteur' }, 'Fermer (répondre plus tard)')));
        return [...fond, this.el('div', { class: 'nv-entree__voile' }, dialogue)];
    }

    /** Pastille d'un joueur. @private */
    pastille(initiale, rang) {
        return this.el('span', { class: 'nv-entree__pastille', 'aria-hidden': 'true', style: `--nv-entree-couleur: var(--nv-joueur-${(rang % 6) + 1})` }, initiale);
    }

    /** En-tête commun des écrans 4 et 5. @private */
    teteInviter(m) {
        const e = this.entree;
        return [
            this.el('div', { class: 'nv-entree__ligne-titre' },
                this.bouton('retour', 'nv-entree__retour', () => e.fermerInviter(), this.icone('retour'), this.el('span', { class: 'nv-lecteur' }, 'Retour à ta partie')),
                this.titre('Inviter des joueurs')),
            this.el('p', { class: 'nv-entree__texte', role: 'status' }, m.intro),
        ];
    }

    /** Bouton « Inviter N joueurs ». @private */
    boutonInviter(m) {
        return this.el('button', {
            type: 'button', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'envoyer', disabled: !m.peutInviter,
            'aria-busy': m.occupe ? 'true' : null, onclick: () => this.entree.envoyerInvitations(),
        }, m.libelle);
    }

    /** Écrans 4 (liste à cocher) et 5 (recherche avec suggestions) : inviter des joueurs présents. @private */
    inviter(m) {
        const e = this.entree;
        if (m.mode === 'liste') {
            const lignes = m.joueurs.map(j => this.el('li', {},
                this.el('label', { class: `nv-entree__joueur nv-entree__dispo${j.inactif ? ' nv-entree__dispo--inactif' : ''}` },
                    this.el('input', { type: 'checkbox', class: 'nv-entree__case-cocher', 'data-cle': `j-${j.cle}`, checked: j.coche, disabled: j.inactif, onchange: () => e.basculer(j.cle) }),
                    this.pastille(j.initiale, j.rang),
                    this.el('span', { class: 'nv-entree__joueur-texte' },
                        this.el('span', { class: 'nv-entree__joueur-nom' }, j.pseudo),
                        this.el('span', { class: 'nv-entree__joueur-etat' }, j.etat)))));
            return [
                this.el('div', { class: 'nv-entree__col nv-entree__col--tete' }, ...this.teteInviter(m)),
                this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' },
                    m.joueurs.length ? this.el('fieldset', { class: 'nv-entree__disponibles' },
                        this.el('legend', { class: 'nv-entree__libelle' }, 'Joueurs disponibles'),
                        this.el('ul', { class: 'nv-entree__liste' }, ...lignes)) : null,
                    this.el('div', { class: 'nv-entree__lancer' },
                        this.erreur(m),
                        this.el('p', { class: 'nv-entree__aide' }, m.compte),
                        this.boutonInviter(m))),
            ];
        }
        this.champ = this.el('input', {
            id: 'nv-entree-recherche', class: 'nv-entree__recherche', 'data-cle': 'recherche', 'data-focus': true, role: 'combobox',
            'aria-expanded': 'false', 'aria-controls': 'nv-entree-suggestions', 'aria-autocomplete': 'list', placeholder: 'Pseudo…',
            autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search',
            oninput: (ev) => e.chercher(ev.target.value),
        });
        this.zoneSuggestions = this.el('ul', { id: 'nv-entree-suggestions', class: 'nv-entree__suggestions', role: 'listbox', 'aria-label': 'Suggestions' });
        this.zoneSelection = this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' });
        this.mettreAJourRecherche(m, null);
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                ...this.teteInviter(m),
                this.el('div', { class: 'nv-entree__cherche' },
                    this.el('label', { class: 'nv-entree__libelle', for: 'nv-entree-recherche' }, 'Pseudo du joueur'),
                    this.el('div', { class: 'nv-entree__champ' }, this.icone('loupe'), this.champ),
                    this.zoneSuggestions)),
            this.zoneSelection,
        ];
    }

    /** Suggestions et sélection, sans toucher au champ de recherche. @private */
    mettreAJourRecherche(m, cle) {
        const e = this.entree;
        if (this.champ.value !== m.texte) this.champ.value = m.texte;
        const ouvert = m.suggestions.length > 0 || m.aucune;
        this.champ.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
        this.zoneSuggestions.hidden = !ouvert;
        this.zoneSuggestions.replaceChildren(
            ...m.suggestions.map(s => this.el('li', { role: 'option', 'aria-selected': 'false', 'aria-disabled': s.inactif ? 'true' : 'false' },
                this.el('button', { type: 'button', class: 'nv-entree__option', 'data-cle': `s-${s.cle}`, disabled: s.inactif, onclick: () => e.choisir(s.cle) },
                    this.pastille(s.initiale, s.rang),
                    this.el('span', { class: 'nv-entree__joueur-nom' }, s.avant, s.milieu ? this.el('mark', {}, s.milieu) : null, s.apres),
                    s.note ? this.el('span', { class: 'nv-entree__joueur-etat' }, s.note) : null))),
            m.aucune ? this.el('li', { class: 'nv-entree__aucune' }, 'Aucun joueur disponible avec ce pseudo.') : null);
        this.zoneSelection.replaceChildren(
            this.el('section', { class: 'nv-entree__joueurs', 'aria-labelledby': 'nv-entree-selection' },
                this.el('h2', { id: 'nv-entree-selection', class: 'nv-entree__sous-titre' }, `Sélectionnés (${m.n})`, m.placesTexte ? this.el('span', { class: 'nv-entree__compte' }, m.placesTexte) : null),
                this.el('ul', { class: 'nv-entree__choisis' }, ...m.choisis.map(c => this.el('li', { class: 'nv-entree__choisi' },
                    this.pastille(c.initiale, c.rang),
                    this.el('span', { class: 'nv-entree__joueur-nom' }, c.pseudo),
                    this.bouton(`r-${c.cle}`, 'nv-entree__retirer', () => e.retirerChoix(c.cle), this.icone('fermer'), this.el('span', { class: 'nv-lecteur' }, `Retirer ${c.pseudo}`)))))),
            this.el('div', { class: 'nv-entree__lancer' }, this.erreur(m), this.boutonInviter(m)));
        if (!cle) return;
        // Le bouton touché a disparu (suggestion choisie, joueur retiré) : retour au champ ; sinon le même bouton
        const meme = this.element.querySelector(`[data-cle="${cle}"]`);
        const cible = meme && !meme.disabled ? meme : this.champ;
        if (this.doc.activeElement !== cible) cible.focus({ preventScroll: true });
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
        const lignes = m.joueurs.map(j => this.el('li', { class: `nv-entree__joueur${j.moi ? ' nv-entree__joueur--moi' : ''}${j.invite ? ' nv-entree__joueur--invite' : ''}`, style: `--nv-entree-couleur: var(--nv-joueur-${(j.rang % 6) + 1})` },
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
                    this.el('p', { class: 'nv-entree__message', role: 'status' }, m.message || '')),
                m.inviter ? this.bouton('inviter', 'nv-bouton nv-entree__action nv-entree__inviter', () => e.ouvrirInviter(), this.icone('inviter'), 'Inviter des joueurs présents') : null),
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
