/**
 * Rendu DOM des écrans d'entrée en partie (#426), sans framework : aucune logique ici (voir {@link Entree}).
 *
 * L'élément reçu prend la classe `nv nv-entree` (et `nv-entree--<écran>`) ; il est masqué (`hidden`) quand la partie
 * est commencée. Styles : composant `nv-entree` du thème (`/theme/navinum.css`), variables `--nv-*` uniquement :
 * une colonne en portrait, deux en paysage (téléphone couché). Les noms des joueurs sont insérés comme texte.
 */
import { Vue, deNom } from './Vue.js';

export class VueEntree extends Vue {
    /**
     * @param {HTMLElement} element - Où afficher les écrans (le jeu le place dans sa page)
     * @param {Entree} entree
     */
    constructor(element, entree) {
        super(element);
        this.entree = entree;
        this.ecran = null;
        /** Clé du dernier bouton touché : c'est lui qui tourne pendant l'action (#689). @private */
        this.touche = null;
        this.arret = entree.onChange((modele) => this.rendre(modele));
        this.rendre(entree.modele());
    }

    /** Affiche le modèle ; garde le focus sur l'élément équivalent, ou le donne au titre d'un nouvel écran. @private */
    rendre(modele) {
        const cle = this.cleActive();
        const suite = { reprise: modele.coequipier ? '-equipe' : '', salle: modele.createur ? '-createur' : '-invite', inviter: `-${modele.mode}`, invitation: `-${modele.invitation && modele.invitation.id}` }[modele.ecran] || '';
        const ecran = modele.ecran ? `${modele.ecran}${suite}` : null;
        const change = ecran !== this.ecran;
        this.ecran = ecran;
        this.occupe = modele.occupe;
        // QR code ouvert ou fermé par-dessus la salle : le focus entre dans la fenêtre, puis revient au bouton
        const qrAvant = this.qrOuvert;
        this.qrOuvert = Boolean(modele.qr);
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
        const e = this.entree;
        this.poserRetour({ rejoindre: () => e.retour(), inviter: () => e.fermerInviter(), salle: () => e.quitter() }[modele.ecran] ?? null);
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

        if (!change && this.qrOuvert !== qrAvant) {
            const suivant = this.element.querySelector(`[data-cle="${this.qrOuvert ? 'fermer-qr' : 'qr'}"]`);
            if (suivant) suivant.focus({ preventScroll: true });
            return;
        }
        const cible = (cle && !change && this.element.querySelector(`[data-cle="${cle}"]`))
            || (change && (this.element.querySelector('[data-focus]') || this.element.querySelector('[data-cle="code"]') || this.element.querySelector('h1')));
        if (cible && !cible.disabled) cible.focus({ preventScroll: true });
    }

    /** Retour de l'en-tête commun (#704) : celui de cet écran, dont le bouton est alors caché par le thème. @private */
    poserRetour(retour) {
        const { bandeau } = this.entree.api;
        if (!bandeau || (retour === null && bandeau.retourEntree !== this.retourPose)) return; // posé par un autre affichage
        this.retourPose = retour;
        bandeau.retourEntree = retour;
    }

    /** @private */
    erreur(modele) {
        return this.el('p', { class: 'nv-entree__erreur', role: 'alert' }, modele.erreur || '');
    }

    /** @private */
    titre(texte) {
        return this.el('h1', { class: 'nv-entree__titre', tabindex: '-1' }, texte);
    }

    /** Bouton `cle` à montrer en cours : l'action vient de lui. @private */
    enCours(cle, action) {
        return { 'aria-busy': this.occupe && this.touche === cle ? 'true' : null, onclick: () => { this.touche = cle; return action(); } };
    }

    /** Grand bouton d'un choix (icône, titre, détail). @private */
    carte(cle, principal, icone, titre, detail, action) {
        return this.el('button', {
            type: 'button', class: `nv-entree__choix${principal ? ' nv-entree__choix--principal' : ''}`, 'data-cle': cle,
            ...this.enCours(cle, action),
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
                this.carte('ici', true, 'entrer', 'Jouer dans cet onglet', 'Tu reprends ta partie ici, à ta place.', () => this.entree.jouerIci()),
                this.erreur(m)),
        ];
    }

    /** Écran 0 (#540) : partie gardée, pas reprise en silence : « Reprendre » ou « Nouvelle partie ». Prévenu qu'un coéquipier y joue encore (#842). @private */
    reprise(m) {
        const e = this.entree;
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                this.titre('Une partie t\'attend'),
                m.coequipier
                    ? this.el('p', { class: 'nv-entree__texte nv-entree__texte--fort', role: 'alert' }, `${m.coequipier} joue encore dans ta partie. Si tu en commences une autre, tu quittes l'équipe.`)
                    : this.el('p', { class: 'nv-entree__texte' }, `Tu as quitté la partie ${m.code} ${m.depuis}. Tu peux y revenir ou en commencer une autre.`)),
            this.el('div', { class: 'nv-entree__col nv-entree__col--choix' },
                this.carte('reprendre', true, 'entrer', 'Reprendre', `Retour dans la partie ${m.code}, à ta place.`, () => e.reprendre()),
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
                m.revenir ? this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'revenir', ...this.enCours('revenir', () => e.reprendre()) }, 'Revenir à ta partie') : null,
                m.montrer ? this.seMontrer(m, 'Me montrer aux autres et rejoindre', () => e.seMontrerEtRejoindre()) : null,
                m.sortie ? this.bouton('sortie', 'nv-bouton nv-entree__sortie', () => e.versPortail(), m.sortie) : null,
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

    /** Écran sous une fenêtre : visible, hors d'atteinte. @private */
    fond(colonnes) {
        colonnes.forEach((col) => {
            col.setAttribute('inert', '');
            col.setAttribute('aria-hidden', 'true');
        });
        return colonnes;
    }

    /** QR code du lien d'invitation (#649), par-dessus la salle du créateur. @private */
    qrCode(m) {
        const fermer = () => this.entree.fermerQr();
        const dialogue = this.el('section', {
            class: 'nv-entree__dialogue nv-entree__dialogue--qr', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-entree-titre-qr',
            onkeydown: (ev) => { if (ev.key === 'Escape') fermer(); },
        },
        this.el('img', { class: 'nv-entree__qr', src: m.qr.image, alt: 'QR code du lien de la partie', width: '300', height: '300' }),
        this.el('div', { class: 'nv-entree__qr-texte' },
            this.el('h2', { id: 'nv-entree-titre-qr', class: 'nv-entree__titre' }, 'Scanne pour jouer'),
            this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Avec l\'appareil photo d\'un téléphone : on entre directement dans la partie.'),
            this.el('p', { class: 'nv-entree__texte' }, 'Code ', this.el('span', { class: 'nv-entree__code-petit' }, m.code || '')),
            this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit', role: 'status' }, `Joueurs ${m.compte}`),
            this.bouton('fermer-qr', 'nv-bouton nv-bouton--principal nv-entree__action', fermer, 'Fermer')));
        return this.el('div', { class: 'nv-entree__voile' }, dialogue);
    }

    /** Écran 6 : invitation reçue, par-dessus le choix. @private */
    invitation(m) {
        const e = this.entree;
        const i = m.invitation;
        const fond = this.fond(this.choix({ ...m, erreur: null }));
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
            this.el('button', { type: 'button', class: 'nv-bouton nv-bouton--principal nv-entree__action', 'data-cle': 'accepter', 'data-focus': true, ...this.enCours('accepter', () => e.accepterInvitation(i.id)) }, 'Accepter')),
        this.bouton('plus-disponible', 'nv-entree__lien', () => e.plusDisponible(i.id), 'Ne plus me montrer disponible'),
        this.bouton('fermer-invitation', 'nv-entree__fermer', () => e.fermerInvitation(), this.icone('fermer'), this.el('span', { class: 'nv-lecteur' }, 'Fermer (répondre plus tard)')));
        return [...fond, this.el('div', { class: 'nv-entree__voile' }, dialogue)];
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
            ...this.enCours('envoyer', () => this.entree.envoyerInvitations()),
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

    /** Écran 3 : saisie du code. @private */
    rejoindre(m) {
        const e = this.entree;
        return [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                this.el('div', { class: 'nv-entree__ligne-titre' },
                    this.bouton('retour', 'nv-entree__retour', () => e.retour(), this.icone('retour'), this.el('span', { class: 'nv-lecteur' }, 'Retour')),
                    this.titre('Rejoindre une partie')),
                this.el('p', { class: 'nv-entree__texte' }, 'Saisis le code que t\'a donné la personne qui a créé la partie. Tu as reçu un lien ? Ouvre-le : tu entres directement.'),
                this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Lettres et chiffres, sans O ni I : impossible de les confondre avec 0 et 1.')),
            this.formulaireCode(m, { classe: 'nv-entree__col nv-entree__col--code', id: 'nv-entree-code', saisir: (code) => e.saisir(code), rejoindre: () => e.rejoindre() }),
        ];
    }

    /** Liste des joueurs et places libres. @private */
    joueurs(m) {
        const lignes = m.joueurs.map(j => this.el('li', { class: `nv-entree__joueur${j.moi ? ' nv-entree__joueur--moi' : ''}${j.invite ? ' nv-entree__joueur--invite' : ''}`, style: `--nv-entree-couleur: var(--nv-joueur-${(j.rang % 6) + 1})` },
            this.el('span', { class: 'nv-entree__pastille', 'aria-hidden': 'true' }, j.initiale),
            this.el('span', { class: 'nv-entree__joueur-texte' },
                this.el('span', { class: 'nv-entree__joueur-nom' }, j.nom),
                this.el('span', { class: 'nv-entree__joueur-etat' }, j.etat)),
            j.retirable ? this.bouton(`retirer-${j.pseudo}`, 'nv-entree__retirer nv-entree__retirer--joueur', () => this.entree.retirerJoueur(j.pseudo), this.icone('fermer'), this.el('span', { class: 'nv-lecteur' }, `Retirer ${j.pseudo} de la partie`)) : null));
        if (m.placesLibres) lignes.push(this.el('li', { class: 'nv-entree__libres' }, m.placesLibres > 1 ? `${m.placesLibres} places libres` : '1 place libre'));
        return this.el('section', { class: 'nv-entree__joueurs', 'aria-labelledby': 'nv-entree-joueurs' },
            this.el('h2', { id: 'nv-entree-joueurs', class: 'nv-entree__sous-titre' }, 'Joueurs ', this.el('span', { class: 'nv-entree__compte' }, m.compte)),
            this.el('ul', { class: 'nv-entree__liste' }, ...lignes));
    }

    /** « Me montrer aux autres » (#499) : ce que cela montre est dit juste au-dessus. @private */
    seMontrer(m, libelle, action) {
        return this.el('button', { type: 'button', class: 'nv-bouton nv-entree__action nv-entree__montrer', 'data-cle': 'montrer', ...this.enCours('montrer', action) },
            this.icone('oeil'), libelle);
    }

    /** Partie ouverte aux autres visiteurs (#499) : interrupteur, ou « Me montrer aux autres ». @private */
    ouverte(m) {
        const o = m.ouverte;
        if (!o) return null;
        if (o.cache) {
            return this.el('section', { class: 'nv-entree__ouverte', 'aria-labelledby': 'nv-entree-ouverte' },
                this.el('h2', { id: 'nv-entree-ouverte', class: 'nv-entree__ouverte-titre' }, 'Partie ouverte'),
                this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, o.texte),
                this.seMontrer(m, 'Me montrer aux autres', () => this.entree.seMontrer()));
        }
        return this.el('div', { class: `nv-entree__ouverte${o.active ? ' nv-entree__ouverte--active' : ''}` },
            this.el('label', { class: 'nv-entree__interrupteur' },
                this.el('span', { class: 'nv-entree__joueur-texte' },
                    this.el('span', { class: 'nv-entree__ouverte-titre' }, 'Partie ouverte'),
                    this.el('span', { id: 'nv-entree-ouverte-texte', class: 'nv-entree__texte nv-entree__texte--petit' }, o.texte)),
                this.el('input', {
                    type: 'checkbox', role: 'switch', 'data-cle': 'ouverte', checked: o.active, 'aria-label': 'Partie ouverte', 'aria-describedby': 'nv-entree-ouverte-texte',
                    onchange: (ev) => this.entree.ouvrir(ev.target.checked),
                })),
            this.el('p', { class: 'nv-entree__ouverte-etat', role: 'status' }, ...(o.etat ? [this.icone('oeil'), o.etat] : [])));
    }

    /** Même joueur sur un autre appareil (#838) ; dit aux lecteurs d'écran par {@link Entree}. @private */
    autreAppareil(m) {
        return m.autreAppareil ? this.el('p', { class: 'nv-entree__autre-appareil' }, m.autreAppareil) : null;
    }

    /** Écrans 2 (créateur) et 7 (invité) : salle d'attente. @private */
    salle(m) {
        const e = this.entree;
        if (!m.createur) {
            return [
                this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                    m.jeu ? this.el('span', { class: 'nv-entree__jeu' }, m.jeu) : null,
                    this.titre(m.hote ? `Partie ${deNom(m.hote)}` : 'Partie'),
                    this.el('div', { class: 'nv-entree__statut', role: 'status' },
                        this.el('span', { class: 'nv-entree__statut-icone' }, this.icone('coche')),
                        this.el('p', { class: 'nv-entree__statut-titre' }, 'Tu es dans la partie'),
                        this.el('p', { class: 'nv-entree__texte' }, `${m.hote || 'Le créateur'} la lancera quand tout le monde sera là. Garde cet écran ouvert.`),
                        this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Code ', this.el('span', { class: 'nv-entree__code-petit' }, m.code || '')))),
                this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' },
                    this.autreAppareil(m),
                    this.joueurs(m),
                    this.erreur(m),
                    this.bouton('quitter', 'nv-bouton nv-entree__action nv-entree__quitter', () => e.quitter(), 'Quitter la partie')),
            ];
        }
        const code = m.code || '';
        const colonnes = [
            this.el('div', { class: 'nv-entree__col nv-entree__col--tete' },
                this.el('div', { class: 'nv-entree__ligne-titre' },
                    this.bouton('quitter', 'nv-entree__retour', () => e.quitter(), this.icone('retour'), this.el('span', { class: 'nv-lecteur' }, 'Quitter la partie')),
                    this.titre('Ta partie'),
                    m.jeu ? this.el('span', { class: 'nv-entree__jeu nv-entree__jeu--droite' }, m.jeu) : null),
                this.el('section', { class: 'nv-entree__carte-code', 'aria-labelledby': 'nv-entree-titre-code' },
                    this.el('h2', { id: 'nv-entree-titre-code', class: 'nv-entree__libelle' }, 'Code de la partie'),
                    this.el('div', { class: 'nv-entree__ligne-code' },
                        this.el('p', { class: 'nv-entree__code', 'aria-label': code.split('').join(' ') }, code),
                        m.qrPropose ? this.bouton('qr', 'nv-bouton nv-entree__action nv-entree__bouton-qr', () => e.ouvrirQr(), this.icone('qr'), 'QR code') : null),
                    this.el('p', { class: 'nv-entree__texte nv-entree__texte--petit' }, 'Les autres touchent « Rejoindre une partie » et saisissent ce code, ou ouvrent ton lien.'),
                    this.el('div', { class: 'nv-entree__partage' },
                        m.partage ? this.bouton('partager', 'nv-bouton nv-bouton--principal nv-entree__action', () => e.partager(), this.icone('partager'), 'Partager') : null,
                        m.courriel ? this.el('a', { class: 'nv-bouton nv-entree__action', 'data-cle': 'courriel', href: m.courriel }, this.icone('courriel'), 'Envoyer par e-mail') : null,
                        this.bouton('copier', 'nv-bouton nv-entree__action', () => e.copier(), this.icone(m.copie ? 'coche' : 'copier'), m.copie ? 'Lien copié' : 'Copier le lien')),
                    this.el('p', { class: 'nv-entree__message', role: 'status' }, m.message || '')),
                this.ouverte(m),
                m.inviter ? this.bouton('inviter', 'nv-bouton nv-entree__action nv-entree__inviter', () => e.ouvrirInviter(), this.icone('inviter'), 'Inviter des joueurs présents') : null),
            this.el('div', { class: 'nv-entree__col nv-entree__col--joueurs' },
                this.autreAppareil(m),
                this.joueurs(m),
                this.el('div', { class: 'nv-entree__lancer' },
                    this.erreur(m),
                    this.el('button', { type: 'button', class: 'nv-bouton nv-entree__action nv-entree__bouton-lancer', 'data-cle': 'lancer', disabled: !m.peutLancer, ...this.enCours('lancer', () => e.lancer()) }, 'Lancer la partie'),
                    this.el('p', { class: 'nv-entree__aide' }, m.aideLancer))),
        ];
        return m.qr ? [...this.fond(colonnes), this.qrCode(m)] : colonnes;
    }

    /** Retire l'affichage (l'élément reste, vide et masqué). */
    detruire() {
        this.poserRetour(null);
        if (this.arret) this.arret();
        this.element.replaceChildren();
        this.element.hidden = true;
    }
}

export default VueEntree;
