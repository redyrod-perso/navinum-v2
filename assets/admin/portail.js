/*
 * Page du portail de l'admin (#820) : l'ordre et les réglages des expositions, les pages communes, et à côté le portail tel qu'il serait.
 * Rien n'est public avant « Mettre en ligne », qui liste les changements ; ils ne sont gardés que dans cette page (pas de brouillon).
 *
 * - `enLigne` : ce que dit le serveur (App\Arbre\PageDuPortail) ; `b` : le même, avec les changements. Seules les différences partent.
 * - Conflit (quelqu'un d'autre a réglé le portail) : les changements sont reposés sur le portail à jour, à relire.
 * - Annuler, 8 secondes après la mise en ligne : l'inverse part au serveur.
 * - Aperçu : les vraies pages du portail, à qui les changements sont envoyés (contrôleur portail--apercu).
 *
 * SortableJS lui est donné ; testé dans assets/lib/navinum-api/tests/portail-admin.test.cjs. Textes posés par `textContent`.
 */
import { compter, h, insecable, requete } from './musee.js';
import { echelleApercu, FORMATS } from './parcours.js';

const A = '00000000-0000-0000-0000-00000000000a';
const MODES = { en_ligne: 'En ligne, chacun sur son appareil', sur_place: 'Sur place, sur les écrans du musée' };
const LIEUX = { musee: 'Tout le musée', exposition: 'Une exposition', interactif: 'Un jeu' };
const NOMBRES = { un: 'un seul joueur', plusieurs: 'plusieurs joueurs' };
/** Même texte que App\Portail\Reglages::PRESENCE. */
const HABITUEL = { en_ligne: { un: '{n} joueur en ligne', plusieurs: '{n} joueurs en ligne' }, sur_place: { un: '{n} joueur ici', plusieurs: '{n} joueurs ici' } };
const COULEURS = { '#e9c46a': 'Or', '#5cc2b5': 'Turquoise', '#f0835f': 'Corail', '#6fb2ef': 'Bleu', '#d9a0e0': 'Mauve' };
const FORMES = { plat: 'Sol plat', globe: 'Sous un globe' };
const texte = (v) => v || 'vide';
/** Réglages d'une exposition : nom dans la liste des changements, valeur en clair. */
const CHAMPS = {
    visible: ['dans le portail', (v) => (v ? 'montrée' : 'cachée')], synopsis: ['présentation', texte],
    couleur: ['couleur de la scène', (v) => COULEURS[v] ?? (v ? `Personnalisée (${v})` : 'celle du thème')], forme: ['forme de la scène', (v) => FORMES[v]],
    question: ['question à découvrir', texte], reponse: ['réponse', texte], mode: ['où joue-t-on ?', (v) => MODES[v]],
};
/** Attente après la dernière frappe avant de redessiner l'aperçu, en ms. */
const ATTENTE = 500;

const copie = (v) => JSON.parse(JSON.stringify(v));
const parId = (page, id) => page.expositions.find((e) => e.id === id);
const ids = (page) => page.expositions.map((e) => e.id);
const memeOrdre = (a, b) => ids(a).join() === ids(b).join();
const cite = (t) => `« ${t} »`;

/** Ce qui change, au format du serveur. */
export function differences(enLigne, b) {
    const d = {};
    if (!memeOrdre(enLigne, b)) d.ordre = ids(b);
    if (b.mode !== enLigne.mode) d.mode = b.mode;
    for (const lieu of Object.keys(LIEUX)) {
        for (const n of Object.keys(NOMBRES)) if (b.presence[lieu][n] !== enLigne.presence[lieu][n]) ((d.presence ??= {})[lieu] ??= {})[n] = b.presence[lieu][n];
    }
    for (const e of b.expositions) {
        const avant = parId(enLigne, e.id);
        for (const c of Object.keys(CHAMPS)) if (e[c] !== avant[c]) ((d.expositions ??= {})[e.id] ??= {})[c] = e[c];
    }
    return d;
}

/** Range les expositions dans l'ordre de `voulu` ; celles qu'il ne connaît pas, à la fin. */
function rangerComme(page, voulu) {
    const rang = (e) => { const i = voulu.indexOf(e.id); return i < 0 ? voulu.length : i; };
    page.expositions.sort((x, y) => rang(x) - rang(y));
}

/** Les mêmes changements, en clair : { id, titre, avant, apres, defaire(b) } ; `id` : l'exposition, `ordre` ou `communes`. */
export function enClair(enLigne, b) {
    const liste = [];
    const noms = (page) => page.expositions.map((e) => e.libelle).join(', ');
    if (!memeOrdre(enLigne, b)) liste.push({ id: 'ordre', titre: 'Ordre des expositions', avant: noms(enLigne), apres: noms(b), defaire: (x) => rangerComme(x, ids(enLigne)) });
    for (const e of b.expositions) {
        const avant = parId(enLigne, e.id);
        for (const [c, [nom, dire]] of Object.entries(CHAMPS)) {
            if (e[c] !== avant[c]) liste.push({ id: e.id, titre: `${e.libelle} : ${nom}`, avant: dire(avant[c]), apres: dire(e[c]), defaire: (x) => { parId(x, e.id)[c] = avant[c]; } });
        }
    }
    if (b.mode !== enLigne.mode) liste.push({ id: 'communes', titre: 'Accueil et profil', avant: MODES[enLigne.mode], apres: MODES[b.mode], defaire: (x) => { x.mode = enLigne.mode; } });
    for (const [lieu, nom] of Object.entries(LIEUX)) {
        for (const [n, combien] of Object.entries(NOMBRES)) {
            const [avant, apres] = [enLigne.presence[lieu][n], b.presence[lieu][n]];
            if (avant !== apres) liste.push({ id: 'communes', titre: `${nom}, ${combien}`, avant: avant || 'texte habituel', apres: apres || 'texte habituel', defaire: (x) => { x.presence[lieu][n] = avant; } });
        }
    }
    return liste;
}

/** Les changements faits sur `ancien`, reposés sur le portail à jour. */
export function reposer(neuf, ancien, b) {
    const page = copie(neuf);
    const d = differences(ancien, b);
    if (d.mode) page.mode = d.mode;
    for (const [lieu, textes] of Object.entries(d.presence ?? {})) Object.assign(page.presence[lieu], textes);
    for (const [id, champs] of Object.entries(d.expositions ?? {})) {
        const e = parId(page, id);
        if (e) Object.assign(e, champs);
    }
    if (d.ordre) rangerComme(page, d.ordre);
    return page;
}

/** Ce qui empêche la mise en ligne, par champ ; le serveur refait ces contrôles. */
export function controler(enLigne, b) {
    const erreurs = {};
    const d = differences(enLigne, b);
    for (const id of Object.keys(d.expositions ?? {})) {
        const { question, reponse } = parId(b, id);
        if (question.trim() && !reponse.trim()) erreurs[`${id}.reponse`] = 'Il manque la réponse à la question.';
        if (!question.trim() && reponse.trim()) erreurs[`${id}.question`] = 'Il manque la question de cette réponse.';
    }
    for (const [lieu, textes] of Object.entries(d.presence ?? {})) {
        for (const [n, t] of Object.entries(textes)) if (t.trim() && !t.includes('{n}')) erreurs[`presence.${lieu}.${n}`] = 'Écris {n} à la place du nombre.';
    }
    return erreurs;
}

/** `Sortable` : SortableJS, sans lui on ne glisse pas ; `delai` : temps pour annuler, en millisecondes. */
export function monterPortail(racine, { envoyer = requete, Sortable = null, delai = 8000 } = {}) {
    const { adresses, jeton, page: depart } = JSON.parse(racine.dataset.portail);
    const $ = (nom) => racine.querySelector(`[data-${nom}]`);
    const [zone, voir, bascule, barre, message, fenetre] = ['page', 'voir', 'bascule', 'barre', 'message', 'fenetre'].map($);
    const etroit = window.matchMedia?.('(max-width: 1099.98px), (max-height: 480px)');

    let enLigne = depart;
    let b = copie(depart);
    let choisi = null; // exposition réglée
    let vue = 'accueil'; // ou une exposition
    let devant = { devant: '', question: false }; // où se place l'aperçu, à l'accueil
    let refus = {}; // champs refusés par le serveur
    let envoi = false;
    let defaire = null;
    let minuteur = 0;
    let tri = null;
    let glisse = false;

    const adresse = (nom, id) => adresses[nom].replace(A, encodeURIComponent(id));
    const expo = (id) => parId(b, id);
    const montrees = (page = b) => page.expositions.filter((e) => e.visible && e.jeux > 0);
    const erreurs = () => ({ ...refus, ...controler(enLigne, b) });

    // --- Messages et fenêtre --------------------------------------------------------------------------------------

    function dire(quoi, inverse = null) {
        clearTimeout(minuteur);
        defaire = inverse;
        message.replaceChildren(h('span', {}, insecable(quoi)), ...(inverse ? [h('button', { type: 'button', click: annuler }, 'Annuler')] : []));
        minuteur = setTimeout(taire, inverse ? delai : 4500);
    }
    function taire() {
        clearTimeout(minuteur);
        defaire = null;
        message.replaceChildren();
    }
    function annuler() {
        const action = defaire;
        taire();
        action?.();
    }
    fenetre.addEventListener('click', (e) => { if (e.target === fenetre) fenetre.close(); });

    // --- Mettre en ligne ------------------------------------------------------------------------------------------

    /** Met `page` en ligne ; `base` : d'où partent les changements qui n'en font pas partie, à garder. */
    async function envoyerTout(page, base, reussi) {
        if (envoi) return;
        envoi = true;
        suivre();
        const reponse = await envoyer(adresses.mettreEnLigne, { _token: jeton, etat: enLigne.etat, changements: JSON.stringify(differences(enLigne, page)) });
        envoi = false;
        if (reponse.ok) {
            const avant = enLigne;
            b = reposer(reponse.page, base, b);
            enLigne = reponse.page;
            refus = {};
            fenetre.close();
            dessiner();
            reussi(avant);
            return;
        }
        if (reponse.page) {
            b = reposer(reponse.page, enLigne, b);
            enLigne = reponse.page;
            if (choisi && !expo(choisi)) choisi = null;
        }
        refus = reponse.erreurs ?? {};
        const [cle] = Object.keys(refus);
        if (cle) { fenetre.close(); allerA(cle); return; }
        dessiner();
        if (fenetre.open && enClair(enLigne, b).length) relire(reponse.error);
        else { fenetre.close(); dire(reponse.error); }
    }

    function publier() {
        const [cle] = Object.keys(erreurs());
        if (cle) { allerA(cle); return; }
        relire();
    }

    function relire(probleme = null) {
        const liste = enClair(enLigne, b);
        if (!liste.length) { fenetre.close(); return; }
        const cachees = !montrees().length && 'Aucune exposition n’est montrée : l’accueil dira qu’aucune n’est ouverte.';
        fenetre.replaceChildren(
            h('div', { class: 'adm-fenetre-tete' }, h('h2', { class: 'h5', id: 'adm-fenetre-titre' }, 'Mettre en ligne'), h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Fermer', click: () => fenetre.close() })),
            h('div', { class: 'adm-fenetre-corps' },
                probleme && h('p', { class: 'alert alert-warning', role: 'alert' }, probleme), cachees && h('p', { class: 'alert alert-warning' }, cachees),
                h('p', { class: 'form-text' }, 'Les visiteurs verront ces changements à leur prochaine page. Une partie en cours continue.'),
                h('ul', { class: 'adm-journal' }, liste.map(({ titre, avant, apres, defaire: remettre }) => h('li', {},
                    h('div', {}, h('strong', {}, titre), h('del', { 'aria-label': `Avant : ${avant}` }, avant), h('ins', { 'aria-label': `Après : ${apres}` }, apres)),
                    h('button', { type: 'button', class: 'btn btn-outline-secondary', 'aria-label': `Défaire : ${titre}`, click: () => { remettre(b); dessiner(); relire(); fenetre.querySelector('.btn-primary')?.focus(); } }, 'Défaire'))))),
            h('div', { class: 'adm-fenetre-pied' }, h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => fenetre.close() }, 'Continuer à régler'),
                h('button', { type: 'button', class: 'btn btn-primary', click: (e) => { e.currentTarget.disabled = true; const page = copie(b); envoyerTout(page, page, (avant) => dire('C’est en ligne', () => remettre(avant))); } }, 'Mettre en ligne')));
        if (!fenetre.open) fenetre.showModal();
    }

    /** « Annuler » après la mise en ligne : l'ancien portail repart, posé sur celui d'aujourd'hui. */
    function remettre(avant) {
        const voulue = copie(enLigne);
        for (const e of voulue.expositions) for (const c of Object.keys(CHAMPS)) e[c] = parId(avant, e.id)?.[c] ?? e[c];
        for (const e of voulue.expositions) if (parId(avant, e.id)?.couleur === null) e.couleur = null;
        rangerComme(voulue, ids(avant));
        envoyerTout(Object.assign(voulue, { mode: avant.mode, presence: copie(avant.presence) }), enLigne, () => dire('Annulé : l’ancien portail est de nouveau en ligne'));
    }

    function toutAnnuler() {
        const avant = b;
        const base = enLigne;
        b = copie(enLigne);
        refus = {};
        dessiner();
        dire('Changements annulés', () => { b = reposer(enLigne, base, avant); dessiner(); });
    }

    // --- Réglages -------------------------------------------------------------------------------------------------

    const viser = (cle) => [...zone.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === cle)?.focus();
    const change = (id, champ) => (id ? expo(id)[champ] !== parId(enLigne, id)[champ] : b[champ] !== enLigne[champ]);

    /** Un réglage : son étiquette, sa marque « changé », son erreur. */
    function reglage(cle, estChange, contenu) {
        const refuse = erreurs()[cle];
        return h('div', { class: `adm-champ adm-reglage${estChange() ? ' adm-change' : ''}`, 'data-reglage': cle }, contenu, h('p', { class: 'adm-erreur', role: 'alert', id: `erreur-${cle}` }, refuse ?? ''));
    }

    /** Texte suivi à la frappe, sans redessiner le champ. */
    function saisie(balise, cle, valeur, attributs, ecrire) {
        const champ = h(balise, {
            class: 'form-control', id: `adm-${cle}`, 'data-cle': cle, 'aria-describedby': `erreur-${cle}`, autocomplete: 'off', ...attributs, ...('input' === balise ? { value: valeur } : {}),
            input: () => { ecrire(champ.value); oublierRefus(cle); suivre(); demander(); },
            change: () => rafraichir(),
        });
        if ('textarea' === balise) champ.value = valeur;
        return champ;
    }

    const oublierRefus = (cle) => { const { [cle]: _, ...reste } = refus; refus = reste; };
    const choix = (nom, valeurs, valeur, prefixe, choisir) => Object.entries(valeurs).map(([v, titre]) => h('label', { class: 'adm-regle' },
        h('input', { type: 'radio', class: 'form-check-input', name: nom, value: v, 'data-cle': `${prefixe}:${v}`, checked: v === valeur, change: () => { choisir(v); dessiner(); } }), h('span', {}, titre)));

    function detail(e) {
        const cle = (c) => `${e.id}.${c}`;
        const regler = (c, v) => { e[c] = v; oublierRefus(cle('couleur' === c || 'forme' === c ? 'scene' : c)); };
        const champ = (c, ...contenu) => reglage(cle(c), () => change(e.id, c), contenu);
        const etiquette = (c, nom) => h('label', { class: 'form-label', for: `adm-${cle(c)}` }, nom);
        const premiere = b.expositions[0] === e;
        return h('div', { class: 'adm-reglages' },
            champ('visible', h('label', { class: 'form-check' }, h('input', { type: 'checkbox', class: 'form-check-input', 'data-cle': cle('visible'), checked: e.visible, change: (x) => { regler('visible', x.target.checked); dessiner(); } }), 'Montrer dans le portail'),
                h('p', { class: 'form-text' }, e.visible ? (e.jeux ? 'Décochée : préparée ici, sans que les visiteurs la voient, même par un QR code.' : 'Aucun jeu pour l’instant : elle apparaîtra avec le premier.') : 'En préparation : ni l’exposition ni ses jeux ne s’ouvrent, même par un QR code.')),
            champ('synopsis', etiquette('synopsis', 'Présentation'), saisie('textarea', cle('synopsis'), e.synopsis, { rows: 3 }, (v) => regler('synopsis', v))),
            e.scene_reglable ? [
                reglage(cle('scene'), () => change(e.id, 'couleur') || change(e.id, 'forme'), [
                    h('div', { role: 'group', 'aria-label': 'Couleur de la scène' }, h('span', { class: 'form-label d-block' }, 'Couleur de la scène'), h('div', { class: 'adm-couleurs' },
                        Object.entries(COULEURS).map(([v, nom]) => {
                            const bouton = h('button', { type: 'button', class: 'adm-couleur', 'data-cle': cle(`couleur:${v}`), 'aria-label': nom, title: nom, 'aria-pressed': e.couleur === v ? 'true' : 'false', click: () => { regler('couleur', v); dessiner(); } });
                            bouton.style.background = v;
                            return bouton;
                        }),
                        h('input', { type: 'color', class: 'form-control form-control-color', 'data-cle': cle('couleur:autre'), 'aria-label': 'Autre couleur', title: 'Autre couleur', value: e.couleur ?? '#5cc2b5', input: (x) => { regler('couleur', x.target.value); suivre(); demander(); }, change: () => dessiner() }),
                        h('button', { type: 'button', class: 'btn btn-link', 'data-cle': cle('couleur:theme'), disabled: null === e.couleur, click: () => { regler('couleur', null); dessiner(); } }, null === e.couleur ? 'Celle du thème' : 'Reprendre celle du thème'))),
                    h('div', { role: 'radiogroup', 'aria-label': 'Forme de la scène', class: 'adm-formes' }, choix(`forme-${e.id}`, FORMES, e.forme, cle('forme'), (v) => regler('forme', v)))]),
            ] : h('p', { class: 'form-text' }, 'Choisis d’abord une image pour sa scène : sa couleur et sa forme se règlent ensuite ici.'),
            h('p', {}, h('a', { href: adresse('scene', e.id) }, 'Changer le sol et les objets de la scène')),
            champ('question', etiquette('question', 'Question à découvrir'), saisie('input', cle('question'), e.question, { type: 'text', maxlength: 150, placeholder: 'D’où vient ce mot ?' }, (v) => regler('question', v)),
                h('p', { class: 'form-text' }, `Une petite surprise sur le chemin, juste ${premiere ? 'après' : 'avant'} l’exposition.`)),
            champ('reponse', etiquette('reponse', 'Réponse'), saisie('textarea', cle('reponse'), e.reponse, { rows: 2, maxlength: 400 }, (v) => regler('reponse', v))),
            champ('mode', h('div', { role: 'radiogroup', 'aria-label': 'Où joue-t-on ?' }, h('span', { class: 'form-label d-block' }, 'Où joue-t-on ?'), choix(`mode-${e.id}`, MODES, e.mode, cle('mode'), (v) => regler('mode', v))),
                'sur_place' === e.mode && e.sans_borne.length > 0 && h('p', { class: 'alert alert-warning mt-2 mb-0' }, `Pas prévu pour un appareil partagé : ${e.sans_borne.join(', ')}.`)),
            h('p', { class: 'form-text' }, e.parcours.length > 0 && [compter(e.parcours.length, 'parcours', 'parcours'), ' : ', ...e.parcours.flatMap((p, i) => [i ? ', ' : '', h('a', { href: adresse('parcours', p.id) }, p.libelle)]), '. '],
                'Nom et dates : ', h('a', { href: `${adresses.musee}#${e.id}` }, 'dans Programmation'), '.'));
    }

    function infos(e, rang) {
        const n = enClair(enLigne, b).filter((c) => c.id === e.id).length;
        return [!e.visible ? 'Cachée' : !e.jeux ? 'Pas encore dans le portail' : montrees()[0] === e ? 'En premier sur le chemin' : null, compter(e.jeux, 'jeu', 'jeux'), 'sur_place' === e.mode && 'sur place', n > 0 && compter(n, 'changement')].filter(Boolean).join(' · ');
    }

    function deplacer(id, vers) {
        const de = ids(b).indexOf(id);
        if (de < 0 || vers < 0 || vers >= b.expositions.length) { dessiner(); if (vers !== de) dire(vers < 0 ? 'Déjà en premier.' : 'Déjà en dernier.'); return; }
        b.expositions.splice(vers, 0, ...b.expositions.splice(de, 1));
        dessiner();
        if (vers !== de) dire(`${cite(expo(id).libelle)} : place ${vers + 1} sur ${b.expositions.length}`);
    }

    function rangee(e, rang) {
        const ouvert = choisi === e.id;
        const fleche = (pas, nom, icone) => h('button', { type: 'button', class: 'adm-icone', 'data-cle': `${pas < 0 ? 'monter' : 'descendre'}:${e.id}`, 'aria-label': `${nom} ${cite(e.libelle)}`, disabled: !b.expositions[rang + pas], click: () => deplacer(e.id, rang + pas) }, h('i', { class: `bi bi-chevron-${icone}`, 'aria-hidden': 'true' }));
        return h('li', { class: `adm-etape${ouvert ? ' adm-choisi' : ''}${e.visible && e.jeux ? '' : ' adm-cachee'}`, 'data-id': e.id },
            h('button', { type: 'button', class: 'adm-icone adm-poignee', 'data-cle': `poignee:${e.id}`, 'aria-label': `Déplacer ${cite(e.libelle)}`, title: 'Glisser, ou flèches du clavier', 'aria-keyshortcuts': 'ArrowUp ArrowDown', keydown: (x) => {
                const pas = { ArrowUp: -1, ArrowDown: 1 }[x.key];
                if (!pas || x.altKey || x.ctrlKey || x.metaKey) return;
                x.preventDefault();
                deplacer(e.id, ids(b).indexOf(e.id) + pas);
            } }, h('i', { class: 'bi bi-grip-vertical', 'aria-hidden': 'true' })),
            h('span', { class: 'adm-rang' }, String(rang + 1)),
            e.image ? h('img', { class: 'adm-etape-image', src: e.image, alt: '', loading: 'lazy', error: (x) => x.target.replaceWith(h('span', { class: 'adm-etape-image' })) }) : h('span', { class: 'adm-etape-image' }),
            h('button', { type: 'button', class: 'adm-ouvre', 'data-cle': `ouvre:${e.id}`, 'aria-expanded': ouvert ? 'true' : 'false', click: () => choisir(ouvert ? null : e.id) }, h('strong', {}, e.libelle), h('small', { 'data-infos': e.id }, infos(e, rang))),
            h('span', { class: 'adm-fleches' }, fleche(-1, 'Monter', 'up'), fleche(1, 'Descendre', 'down')),
            ouvert && detail(e));
    }

    function communes() {
        return h('section', { 'data-communes': true }, h('h2', { class: 'h5' }, 'Les pages communes'),
            reglage('mode', () => change(null, 'mode'), [h('div', { role: 'radiogroup', 'aria-label': 'Accueil et profil' }, h('span', { class: 'form-label d-block' }, 'Accueil et profil'), choix('mode', MODES, b.mode, 'mode', (v) => { b.mode = v; oublierRefus('mode'); })),
                h('p', { class: 'form-text' }, 'Proposé aussi pour une nouvelle exposition. Chaque exposition a son propre choix.')]),
            h('h3', { class: 'h6' }, 'Combien de joueurs sont là'), h('p', { class: 'form-text' }, '{n} devient le nombre. Vide : le texte habituel, en gris.'),
            Object.entries(LIEUX).map(([lieu, nom]) => h('fieldset', { class: 'adm-presence' }, h('legend', {}, nom), Object.entries(NOMBRES).map(([n, combien]) => {
                const cle = `presence.${lieu}.${n}`;
                return reglage(cle, () => b.presence[lieu][n] !== enLigne.presence[lieu][n], [h('label', { class: 'form-label', for: `adm-${cle}` }, combien[0].toUpperCase() + combien.slice(1)),
                    saisie('input', cle, b.presence[lieu][n], { type: 'text', maxlength: 40, placeholder: HABITUEL[b.mode][n] }, (v) => { b.presence[lieu][n] = v; })]);
            }))));
    }

    function dessiner() {
        if (glisse) return;
        const actif = zone.contains(document.activeElement) ? document.activeElement.dataset.cle : null;
        zone.replaceChildren(
            h('header', { class: 'adm-parcours-tete' }, h('div', { class: 'adm-titre' }, h('h1', { class: 'h3' }, 'Portail'), h('a', { class: 'btn btn-outline-secondary', href: adresses.portail, target: '_blank' }, 'Voir en ligne'))),
            h('section', {}, h('h2', { class: 'h5' }, 'Le chemin des expositions'),
                b.expositions.length ? [h('p', { class: 'form-text' }, 'La première est celle qu’on voit en arrivant.'), h('ol', { class: 'adm-etapes' }, b.expositions.map(rangee))]
                    : h('div', { class: 'adm-parcours-vide' }, h('p', {}, 'Aucune exposition pour l’instant.'), h('a', { class: 'btn btn-primary', href: adresses.musee }, 'En créer une dans Programmation')),
                b.terminees > 0 && h('p', { class: 'form-text' }, `${compter(b.terminees, 'exposition terminée n’est', 'expositions terminées ne sont')} plus dans le portail : `, h('a', { href: adresses.musee }, 'Le musée'), '.')),
            communes());
        if (actif) {
            const suivant = [...zone.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === actif);
            if (suivant?.disabled) viser(actif.startsWith('monter') || actif.startsWith('descendre') ? `ouvre:${actif.split(':')[1]}` : actif.replace(/:theme$/, ':autre'));
            else suivant?.focus({ preventScroll: true });
        }
        brancherGlisser();
        suivre();
        rafraichir();
    }

    /** Ce qui suit la frappe, sans toucher aux champs : marques, erreurs, barre du bas. */
    function suivre() {
        const liste = enClair(enLigne, b);
        const fautes = erreurs();
        zone.querySelectorAll('[data-reglage]').forEach((el) => {
            const [id, ...reste] = el.dataset.reglage.split('.');
            const e = expo(id);
            const change_ = e ? ('scene' === reste[0] ? change(id, 'couleur') || change(id, 'forme') : change(id, reste[0])) : 'mode' === id ? change(null, 'mode') : b.presence[reste[0]][reste[1]] !== enLigne.presence[reste[0]][reste[1]];
            el.classList.toggle('adm-change', change_);
            const erreur = el.querySelector('.adm-erreur');
            const texteErreur = fautes[el.dataset.reglage] ?? '';
            if (erreur.textContent !== texteErreur) erreur.textContent = texteErreur;
            el.querySelector('.form-control')?.setAttribute('aria-invalid', texteErreur ? 'true' : 'false');
        });
        zone.querySelectorAll('[data-infos]').forEach((el) => { el.textContent = infos(expo(el.dataset.infos)); });
        barre.hidden = !liste.length;
        const [faute] = Object.values(fautes);
        const boutons = barre.contains(document.activeElement) ? document.activeElement.dataset.barre : null;
        barre.classList.toggle('adm-faux', Boolean(faute));
        barre.replaceChildren(h('p', {}, h('strong', {}, faute ?? `${compter(liste.length, 'changement')} pas encore en ligne`), h('small', {}, 'Les visiteurs voient toujours l’ancien portail.')),
            h('button', { type: 'button', class: 'btn btn-outline-secondary', 'data-barre': 'annuler', disabled: envoi, click: toutAnnuler }, 'Tout annuler'),
            h('button', { type: 'button', class: 'btn btn-primary', 'data-barre': 'publier', disabled: envoi, click: publier }, 'Mettre en ligne…'));
        if (boutons) barre.querySelector(`[data-barre="${boutons}"]`).focus();
        outils(liste.length > 0);
    }

    function choisir(id, { question = false, montrer = false } = {}) {
        choisi = id;
        devant = { devant: id ?? '', question };
        if (id && 'accueil' !== vue) vue = montrees().includes(expo(id)) ? id : 'accueil';
        dessiner();
        if (montrer && id) zone.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'start' });
    }

    /** Ouvre le réglage d'une erreur et y met le curseur. */
    function allerA(cle) {
        const [id, champ] = cle.split('.');
        basculer(false);
        if (expo(id)) choisir(id, { question: ['question', 'reponse'].includes(champ) }); else dessiner();
        const reglageVise = [...zone.querySelectorAll('[data-reglage]')].find((e) => e.dataset.reglage === cle);
        reglageVise?.scrollIntoView({ block: 'center' });
        reglageVise?.querySelector('input, textarea, button')?.focus({ preventScroll: true });
    }

    function brancherGlisser() {
        tri?.destroy();
        const liste = zone.querySelector('.adm-etapes');
        tri = Sortable && liste ? Sortable.create(liste, {
            handle: '.adm-poignee', draggable: '.adm-etape', animation: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 120,
            forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6,
            ghostClass: 'adm-fantome', fallbackClass: 'adm-volant',
            onStart: () => { glisse = true; },
            onEnd: ({ item }) => { glisse = false; deplacer(item.dataset.id, [...liste.querySelectorAll('.adm-etape')].indexOf(item)); },
        }) : null;
    }

    // --- Ce que voit le visiteur ----------------------------------------------------------------------------------

    let format = etroit?.matches ? (window.matchMedia('(max-height: 480px)').matches ? 'couche' : 'telephone') : 'ordinateur';
    let joueurs = true;
    let comparer = false;
    let dernier = null; // dernière demande dessinée
    let attente = 0;
    let numero = 0;
    let cadre = null;
    const appareil = h('div', { class: 'adm-appareil' });
    const mot = h('p', { class: 'adm-voir-mot', hidden: true }, 'Ce que les visiteurs voient en ce moment');
    const scene = h('div', { class: 'adm-voir-scene' }, appareil, mot);
    const pages = h('select', { class: 'form-select', 'aria-label': 'Page montrée', change: () => { vue = pages.value; if ('accueil' !== vue) { choisi = vue; devant = { devant: vue, question: false }; } dessiner(); } });
    const formats = h('div', { class: 'btn-group', role: 'group', 'aria-label': 'Appareil montré' }, Object.entries(FORMATS).map(([id, [nom]]) => h('button', { type: 'button', class: 'btn btn-outline-secondary', 'data-choix': id, click: () => { format = id; tailler(); } }, nom)));
    const avecJoueurs = h('label', { class: 'form-check' }, h('input', { type: 'checkbox', class: 'form-check-input', checked: true, change: (e) => { joueurs = e.target.checked; rafraichir(); } }), 'Avec des joueurs');
    const actuel = h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => { comparer = !comparer; outils(true); rafraichir(); } }, 'Voir l’actuel');

    function outils(change_) {
        if (!change_) comparer = false;
        actuel.disabled = !change_;
        actuel.setAttribute('aria-pressed', comparer ? 'true' : 'false');
        actuel.classList.toggle('active', comparer);
        mot.hidden = !comparer;
        const visibles = montrees(comparer ? enLigne : b);
        if (!visibles.some((e) => e.id === vue)) vue = 'accueil';
        pages.replaceChildren(h('option', { value: 'accueil' }, 'Accueil'), ...visibles.map((e) => h('option', { value: e.id }, e.libelle)));
        pages.value = vue;
    }

    function tailler() {
        formats.querySelectorAll('[data-choix]').forEach((x) => {
            x.classList.toggle('active', x.dataset.choix === format);
            x.setAttribute('aria-pressed', x.dataset.choix === format ? 'true' : 'false');
        });
        const [, largeur, hauteur] = FORMATS[format];
        const e = echelleApercu({ largeur: scene.clientWidth - 24, hauteur: scene.clientHeight - 24 }, [largeur, hauteur]);
        if (e <= 0) return;
        Object.assign(appareil.style, { width: `${largeur * e}px`, height: `${hauteur * e}px` });
        appareil.querySelectorAll('iframe').forEach((x) => Object.assign(x.style, { width: `${largeur}px`, height: `${hauteur}px`, transform: `scale(${e})` }));
    }

    function demander() {
        clearTimeout(attente);
        attente = setTimeout(rafraichir, ATTENTE);
    }

    /** Un cadre neuf à chaque fois, montré une fois prêt : rien ne clignote, et l'historique du navigateur ne se remplit pas. */
    function rafraichir() {
        clearTimeout(attente);
        if (voir.hidden || (etroit?.matches && !racine.classList.contains('adm-sur-apercu'))) return;
        const donnees = { changements: JSON.stringify(comparer ? {} : differences(enLigne, b)), vue, devant: devant.devant, surprise: devant.question ? '1' : '', joueurs: joueurs ? '1' : '' };
        const demande = JSON.stringify([donnees, enLigne.etat]);
        if (demande === dernier) return;
        dernier = demande;
        numero += 1;
        const nom = `adm-apercu-${numero}`;
        const neuf = h('iframe', { title: 'Aperçu du portail', name: nom, class: 'adm-attend-cadre' });
        appareil.querySelectorAll('.adm-attend-cadre').forEach((x) => x.remove()); // demande dépassée
        appareil.append(neuf);
        tailler();
        const formulaire = h('form', { method: 'post', action: adresses.apercu, target: nom, hidden: true }, Object.entries({ _token: jeton, ...donnees }).map(([cle, valeur]) => h('input', { type: 'hidden', name: cle, value: valeur })));
        neuf.addEventListener('load', () => {
            // Certains navigateurs annoncent d'abord la page vide
            if ('about:blank' === neuf.contentWindow?.location.href) return;
            cadre?.remove();
            cadre = neuf;
            neuf.classList.remove('adm-attend-cadre');
        });
        document.body.append(formulaire);
        formulaire.submit();
        formulaire.remove();
    }

    window.addEventListener('message', ({ source, origin, data }) => {
        if (!cadre || source !== cadre.contentWindow || origin !== window.location.origin || 'navinum:apercu-touche' !== data?.type) return;
        if (data.accueil) { vue = 'accueil'; dessiner(); return; }
        if (comparer) { dire('C’est le portail actuel : reviens à tes changements pour régler.'); return; }
        if (data.presence) {
            basculer(false);
            zone.querySelector('[data-communes]').scrollIntoView({ block: 'start' });
            viser('presence.musee.plusieurs');
            return;
        }
        const id = data.exposition ?? ('accueil' === vue && 1 !== montrees().length ? null : 'accueil' === vue ? montrees()[0].id : vue);
        if (!expo(id)) return;
        basculer(false);
        choisir(id, { question: Boolean(data.question), montrer: !data.question });
        if (data.question) { zone.querySelector(`[data-reglage="${id}.question"]`)?.scrollIntoView({ block: 'center' }); viser(`${id}.question`); } else viser(`ouvre:${id}`);
        if (data.etape) dire('Les jeux se règlent dans la page de leur parcours');
    });

    let defile = 0; // où en étaient les réglages, sur un écran étroit
    function basculer(apercu) {
        const change_ = apercu !== racine.classList.contains('adm-sur-apercu');
        if (change_ && apercu) defile = window.scrollY;
        racine.classList.toggle('adm-sur-apercu', apercu);
        if (change_ && etroit?.matches) window.scrollTo(0, apercu ? 0 : defile);
        [...bascule.children].forEach((x, i) => x.setAttribute('aria-pressed', (1 === i) === apercu ? 'true' : 'false'));
        tailler();
        rafraichir();
    }
    bascule.replaceChildren(...['Régler', 'Aperçu'].map((t, i) => h('button', { type: 'button', click: () => basculer(1 === i) }, t)));

    // --- Départ ---------------------------------------------------------------------------------------------------

    window.addEventListener('beforeunload', (e) => { if (enClair(enLigne, b).length) e.preventDefault(); });
    voir.replaceChildren(h('div', { class: 'adm-voir-barre' }, pages, actuel, formats, avecJoueurs), scene);
    [zone, voir, bascule].forEach((e) => { e.hidden = false; });
    racine.classList.add('adm-parcours-pret');
    dessiner();
    basculer(false);
    if (window.ResizeObserver) new window.ResizeObserver(tailler).observe(scene);
    etroit?.addEventListener?.('change', () => { tailler(); rafraichir(); });
}
