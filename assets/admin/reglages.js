/*
 * Page « Réglages d'un jeu » de l'admin (#822, listes et choix en images #823) : une page à la fois, le sommaire à gauche. Tout est dessiné d'après le JSON Schema du
 * jeu (reglages-modele.js) ; rien n'est propre à un jeu.
 *
 * - Rien n'est enregistré avant « Enregistrer », qui envoie d'un coup la configuration et l'étape dans le portail. Le serveur vérifie tout.
 * - Pendant la frappe, le champ n'est jamais redessiné : seuls le sommaire, le titre de la page et la barre suivent.
 * - La page ouverte est dans l'adresse (`#contenu`, `#themes.0`) : le bouton Retour du navigateur revient à la page d'avant.
 *
 * - Listes : glisser la poignée, ou ses flèches du clavier ; ajouter, dupliquer, supprimer ; « Annuler » défait le dernier geste.
 *
 * SortableJS lui est donné. Textes posés par `textContent`. Testé dans assets/lib/navinum-api/tests/reglages-admin.test.cjs.
 */
import { compter, h, insecable, requete } from './musee.js';
import { copie, court, creerModele, estSection, ETAPE, feuille, joindre, nu, parent } from './reglages-modele.js';
import { MASQUE } from './schema.js';

/** Au-delà, un choix se fait dans une liste déroulante. */
const BOUTONS_MAX = 4;
/** Au-delà, un choix s'ouvre dans une fenêtre avec sa recherche. */
const LISTE_MAX = 14;
const RESULTATS_MAX = 25;
const FRAPPE = 150;

const LIVREE = 'Image livrée avec le jeu : '; // nom donné par le serveur (MediasConfiguration)
const cite = (texte) => `« ${court(texte, 40)} »`;

const ancre = (p) => `#${encodeURI(p)}`;
const identifiant = (p) => `r-${p.replace(/[^\w-]/g, (c) => `_${c.codePointAt(0)}`)}`;
const icone = (nom) => h('i', { class: `bi bi-${nom}`, 'aria-hidden': 'true' });

/** `Sortable` : SortableJS, sans lui on ne glisse pas ; `delai` : temps pour annuler, en millisecondes ; `chargerTexte` : l'éditeur des textes mis en forme (tests). */
export function monterReglages(racine, donnees, { envoyer = requete, Sortable = null, delai = 8000, chargerTexte = () => import('./texte-editeur.js') } = {}) {
    const m = creerModele(donnees);
    const $ = (nom) => racine.querySelector(`[data-${nom}]`);
    const [plan, zone, barre, message, choixImage, dialogueTexte] = ['plan', 'regler', 'barre', 'message', 'choix-image', 'texte-image'].map($);
    const ajoutImage = $('ajout-image');
    const fenetre = h('dialog', { class: 'adm-fenetre', 'aria-labelledby': 'adm-fenetre-titre' });
    racine.append(fenetre);
    const etroit = window.matchMedia?.('(max-width: 767.98px) and (orientation: portrait)');

    let etat = donnees.page;
    let page = null; // null, sur un écran étroit : le sommaire
    let replies = null; // réglages repliés de la page ouverte : calculés à son ouverture, ils ne bougent pas pendant la saisie
    let erreurs = [];
    let envoi = false;
    let minuteur = 0;
    let frappe = 0;
    let riches = [];
    let tris = []; // SortableJS, un par liste
    let dessinee = null; // page montrée
    let imagePour = null; // réglage qui attend une image ajoutée à la médiathèque
    const enAttente = new Set(); // textes mis en forme dont la dernière frappe n'est pas encore écrite

    const source = (image) => {
        if (!image) return null;
        if (/^(\/|https?:)/.test(image)) return image;
        try { return new URL(image, donnees.images).href; } catch { return null; } // jeu qui n'est pas hébergé par Navinum
    };
    const vignette = (image, classe = 'adm-etape-image') => {
        const src = source(image);
        const img = src && h('img', { class: classe, src: donnees.miniatures?.[image] ?? src, alt: '', loading: 'lazy' });
        img?.addEventListener('error', () => img.remove());
        return img;
    };

    function dire(texte, defaire = null) {
        clearTimeout(minuteur);
        message.replaceChildren(...[h('span', {}, insecable(texte)), defaire && h('button', { type: 'button', click: defaire }, 'Annuler')].filter(Boolean));
        minuteur = setTimeout(taire, defaire ? delai : 6000);
    }
    /** Le dernier geste ne s'annule plus. */
    function taire() {
        clearTimeout(minuteur);
        message.replaceChildren();
    }

    // --- Sommaire et recherche ------------------------------------------------------------------------------------------------

    const q = h('input', { class: 'form-control', type: 'search', 'aria-label': 'Chercher un réglage ou un texte', placeholder: 'Chercher un réglage ou un texte', autocomplete: 'off', input: () => { clearTimeout(frappe); frappe = setTimeout(trouver, FRAPPE); }, keydown: surRecherche });
    const trouves = h('div', { class: 'adm-trouves', hidden: true });
    const arbre = h('div', {});
    plan.replaceChildren(h('div', { class: 'adm-chercher' }, q), trouves, arbre);

    function ligne(p, niveau, changes) {
        const sous = m.sousPages(p);
        const actif = page === p;
        const ouvert = actif || (null !== page && (m.fil(page).includes(p) || m.dans(p, page)));
        return h('li', {},
            h('button', { type: 'button', class: `adm-plan-lien${niveau ? '' : ' adm-plan-section'}`, style: `--niveau: ${niveau}`, 'aria-current': actif ? 'page' : null, click: () => aller(p) },
                h('span', {}, m.nom(p)),
                changes.some((c) => m.dans(p, c)) && h('i', { class: 'adm-pastille', title: 'Pas encore enregistré', role: 'img', 'aria-label': 'Pas encore enregistré' }),
                nombre(p)),
            ouvert && sous.length > 0 && h('ul', {}, sous.map((s) => ligne(s, niveau + 1, changes))));
    }
    /** Nombre d'éléments, si la page est une liste. */
    function nombre(p) {
        const l = estSection(p) ? m.seul(p) : p;
        return l && 'liste' === m.sorte(l) && h('small', {}, String(m.lire(l)?.length ?? 0));
    }
    const dessinerPlan = () => {
        const changes = m.changements();
        arbre.replaceChildren(h('ul', {}, m.sections.map((s) => ligne(s, 0, changes))));
    };

    /** Le texte avec le premier mot cherché marqué, autour de lui s'il est long. */
    function marquer(texte, demande) {
        const mot = nu(demande).split(/\s+/).find(Boolean) ?? '';
        const i = nu(texte).length === texte.length ? nu(texte).indexOf(mot) : -1;
        if (i < 0) return [court(texte, 80)];
        const debut = Math.max(0, i - 25);
        const fin = i + mot.length;
        return [debut ? '…' : '', texte.slice(debut, i), h('mark', {}, texte.slice(i, fin)), texte.slice(fin, fin + 60), texte.length > fin + 60 ? '…' : ''];
    }
    function trouver() {
        clearTimeout(frappe);
        finirSaisies();
        const l = m.chercher(q.value);
        arbre.hidden = null !== l;
        trouves.hidden = null === l;
        if (!l) return;
        trouves.replaceChildren(h('p', { role: 'status' }, l.length ? `${compter(l.length, 'résultat')}${l.length > RESULTATS_MAX ? `, les ${RESULTATS_MAX} premiers` : ''}` : 'Aucun réglage ni texte trouvé.'),
            h('ul', {}, l.slice(0, RESULTATS_MAX).map((t) => {
                const ou = m.pageDe(t.p);
                return h('li', {}, h('button', { type: 'button', click: () => { q.value = ''; trouver(); atteindre(t.p); } },
                    t.texte && nu(t.texte).includes(nu(q.value).trim().split(/\s+/)[0]) ? h('span', {}, marquer(t.texte, q.value)) : h('strong', {}, marquer(t.titre, q.value)),
                    h('small', {}, [...m.fil(ou).slice(-1), ou].map((p) => court(m.nom(p), 32)).join(' › '), t.texte ? ` · ${t.titre}` : '')));
            })));
    }
    function surRecherche(e) {
        if ('Escape' === e.key && q.value) { e.preventDefault(); q.value = ''; trouver(); }
        if ('Enter' === e.key || 'ArrowDown' === e.key) {
            e.preventDefault();
            trouver();
            const premier = trouves.querySelector('button');
            if ('Enter' === e.key) premier?.click(); else premier?.focus();
        }
    }
    trouves.addEventListener('keydown', (e) => {
        const l = [q, ...trouves.querySelectorAll('button')];
        const i = l.indexOf(document.activeElement);
        const cible = { ArrowDown: i + 1, ArrowUp: i - 1 }[e.key];
        if (undefined === cible || i < 0) return;
        e.preventDefault();
        l[cible]?.focus();
    });

    // --- Un réglage, d'après son schéma ---------------------------------------------------------------------------------------

    /** Attributs communs à une saisie. */
    const saisie = (p, plus = {}) => ({ id: identifiant(p), 'data-c': p, 'aria-describedby': `${identifiant(p)}-aide`, ...plus });
    const options = (p, liste, valeur, plus = {}) => {
        const connue = liste.some((c) => c.valeur === valeur);
        return h('select', saisie(p, { class: 'form-select', ...plus }),
            !connue && h('option', { value: '', selected: true }, valeur ? String(valeur) : 'À choisir'),
            liste.map((c, i) => h('option', { value: String(i), selected: c.valeur === valeur }, c.nom)));
    };
    const valeurs = (p) => m.designes(p) ?? m.choix(m.schemaDe(p));

    /** Peu de choix, courts, qui ne changent pas pendant la saisie : tous visibles. */
    const enBoutons = (p) => { const l = m.choix(m.schemaDe(p)); return null === m.designes(p) && !m.ui(p).images && l.length <= BOUTONS_MAX && l.every((c) => c.nom.length < 40); };

    const SAISIES = {
        texte(p, s, v) {
            const long = 'textarea' === s.format || (s.maxLength > 110 && 255 !== s.maxLength);
            const texte = v ?? '';
            if (!long) return h('input', saisie(p, { class: 'form-control', type: 'text', value: String(texte), maxlength: s.maxLength, placeholder: joindre(ETAPE, 'titre') === p ? etat.repli : null }));
            const zoneTexte = h('textarea', saisie(p, { class: 'form-control', rows: 3, maxlength: s.maxLength }));
            zoneTexte.value = texte;
            return zoneTexte;
        },
        nombre(p, s, v) {
            if (m.designes(p)) return options(p, valeurs(p), v);
            const pas = 'integer' === s.type ? 1 : 'any';
            const nombreSaisi = h('input', saisie(p, { class: 'form-control', type: 'number', inputmode: 'integer' === s.type ? 'numeric' : 'decimal', value: v ?? '', min: s.minimum, max: s.maximum, step: pas }));
            const curseur = undefined !== s.minimum && undefined !== s.maximum && s.maximum - s.minimum <= 300
                && h('input', { class: 'form-range', type: 'range', tabindex: -1, 'aria-hidden': 'true', min: s.minimum, max: s.maximum, step: 'integer' === s.type ? 1 : (s.maximum - s.minimum) / 100, value: v ?? s.minimum, 'data-curseur': p });
            return h('div', { class: 'adm-nombre' }, nombreSaisi, curseur);
        },
        oui: (p, s, v) => h('input', saisie(p, { class: 'form-check-input', type: 'checkbox', checked: true === v })),
        choix(p, s, v) {
            const liste = valeurs(p);
            if (enBoutons(p)) {
                return h('div', { class: 'adm-choix', role: 'radiogroup', 'aria-labelledby': `${identifiant(p)}-nom`, 'aria-describedby': `${identifiant(p)}-aide` },
                    liste.map((c, i) => h('label', {}, h('input', { type: 'radio', class: 'form-check-input', name: identifiant(p), id: i ? null : identifiant(p), 'data-c': p, value: String(i), checked: c.valeur === v }), c.nom)));
            }
            if (m.ui(p).images) return enImage(p, v);
            return liste.length > LISTE_MAX ? ouvreChoix(p, m.dire(p) || liste.find((c) => c.valeur === v)?.nom || 'À choisir', 'adm-choix-long') : options(p, liste, v);
        },
        cases(p, s, v) {
            const cochees = [v].flat();
            const noms = m.choix(m.schemaDe(joindre(p, 0))).map((c, i) => h('label', {}, h('input', { type: 'checkbox', class: 'form-check-input', id: i ? null : identifiant(p), 'data-coche': p, value: String(i), checked: cochees.includes(c.valeur) }), c.nom));
            const longue = noms.length > LISTE_MAX;
            // Beaucoup de choix : ce qui est coché d'abord, et une recherche
            if (longue) noms.sort((a, b) => b.querySelector('input').checked - a.querySelector('input').checked);
            const groupe = h('div', { class: `adm-choix${longue ? ' adm-choix-defile' : ''}`, role: 'group', 'aria-labelledby': `${identifiant(p)}-nom`, 'aria-describedby': `${identifiant(p)}-aide` }, noms);
            if (!longue) return groupe;
            const filtrer = (e) => { const mots = nu(e.target.value).split(/\s+/).filter(Boolean); noms.forEach((n) => { n.hidden = !mots.every((x) => nu(n.textContent).includes(x)); }); };
            return h('div', {}, h('input', { class: 'form-control mb-2', type: 'search', placeholder: `Chercher parmi ${noms.length}`, 'aria-label': `Chercher dans « ${m.titre(p)} »`, autocomplete: 'off', input: filtrer }), groupe);
        },
        image: (p, s, v) => enImage(p, v),
        mediatheque: (p, s, v) => h('div', { class: 'adm-image' }, vignette(m.image(p), 'adm-image-montree'), h('div', {},
            h('p', {}, v ? 'Image choisie pour cette étape' : 'Celle du jeu'),
            h('button', saisie(p, { type: 'button', class: 'btn btn-outline-secondary', click: () => { choixImage.querySelector('input').value = v ?? ''; choixImage.querySelector('[data-choisir]').click(); } }), v ? 'Changer' : 'Choisir une image'), ' ',
            v && h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => poser(p, '') }, 'Retirer'))),
        riche(p, s, v) {
            const texte = h('textarea', saisie(p, { class: 'form-control', rows: 5 }));
            texte.value = v ?? '';
            return texte; // l'éditeur se place devant : brancherTextes()
        },
        /** Ce que la page ne sait pas dessiner : la valeur en JSON, vérifiée quand on quitte le champ. */
        json(p, s, v) {
            const texte = h('textarea', saisie(p, { class: 'form-control font-monospace', rows: 5, spellcheck: 'false', 'data-json': true }));
            texte.value = undefined === v ? '' : JSON.stringify(m.secret(p) ? MASQUE : v, null, 2);
            texte.readOnly = m.secret(p);
            return texte;
        },
    };

    /** Bouton qui ouvre les choix d'un réglage : son nom, puis ce qui est choisi. */
    const ouvreChoix = (p, texte, classe) => h('button', saisie(p, { type: 'button', class: `btn btn-outline-secondary ${classe}`, 'aria-haspopup': 'dialog', 'aria-labelledby': `${identifiant(p)}-nom ${identifiant(p)}`, click: () => choisir(p) }), texte);
    const nomDImage = (nom) => (nom.startsWith(LIVREE) ? nom.slice(LIVREE.length).split('/').at(-1) : nom);

    /** Un choix en images : celle qui est choisie, et de quoi en changer. */
    function enImage(p, v) {
        const rien = undefined === v || null === v || '' === v;
        const retirable = !rien && (!m.obligatoire(p) || m.choix(m.schemaDe(p)).some((c) => '' === c.valeur));
        return h('div', { class: 'adm-image' }, vignette(m.image(p), 'adm-image-montree'), h('div', {},
            h('p', {}, rien ? 'Aucune image choisie' : nomDImage(m.dire(p))),
            ouvreChoix(p, rien ? 'Choisir une image' : 'Changer', ''), ' ',
            retirable && h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => poser(p, '') }, 'Retirer')));
    }

    /** Fenêtre d'un choix : en vignettes ou en liste, avec sa recherche. « Groupe · nom » se range sous son groupe. */
    function choisir(p) {
        finirSaisies();
        const mediatheque = 'image' === m.sorte(p);
        const enVignettes = mediatheque || Boolean(m.ui(p).images);
        const v = m.lire(p);
        const l = valeurs(p).filter((c) => !enVignettes || '' !== c.valeur).map((c) => {
            if (mediatheque) return { ...c, nom: nomDImage(c.nom), groupe: c.nom.startsWith(LIVREE) ? 'Livrées avec le jeu' : 'Médiathèque' };
            const [groupe, ...reste] = c.nom.split(' · ');
            return reste.length && !enVignettes ? { ...c, nom: reste.join(' · '), groupe } : { ...c, groupe: '' };
        });
        const groupes = [...new Set(l.map((c) => c.groupe))];
        const ici = l.find((c) => c.valeur === v)?.groupe;
        groupes.sort((a, b) => (b === ici) - (a === ici)); // celui de la valeur choisie d'abord
        const corps = h('div', { class: 'adm-fenetre-corps' });
        const compte = h('p', { class: 'form-text mb-0', role: 'status' });
        const retenir = (valeur) => { fenetre.close(); poser(p, valeur); };
        const montrer = () => {
            const mots = nu(cherche.value).split(/\s+/).filter(Boolean);
            const gardes = l.filter((c) => mots.every((x) => nu(`${c.groupe} ${c.nom}`).includes(x)));
            compte.textContent = !gardes.length ? 'Rien ne correspond.' : mots.length ? compter(gardes.length, 'choix', 'choix') : '';
            corps.replaceChildren(...groupes.flatMap((g) => {
                const ceux = gardes.filter((c) => c.groupe === g);
                if (!ceux.length) return [];
                const boutons = h('div', { class: enVignettes ? 'adm-vignettes' : 'adm-choix-liste' }, ceux.map((c) => h('button', { type: 'button', 'aria-pressed': c.valeur === v ? 'true' : 'false', click: () => retenir(c.valeur) }, enVignettes && vignette(m.image(p, c.valeur), ''), h('span', {}, c.nom))));
                return g ? [h('h3', { class: 'h6' }, g, ' ', h('small', { class: 'text-secondary' }, String(ceux.length))), boutons] : [boutons];
            }));
        };
        const cherche = h('input', { class: 'form-control', type: 'search', placeholder: `Chercher parmi ${l.length}`, 'aria-label': 'Chercher', autocomplete: 'off', input: montrer });
        fenetre.classList.toggle('adm-fenetre-large', enVignettes);
        fenetre.replaceChildren(
            h('div', { class: 'adm-fenetre-tete' }, h('h2', { class: 'h5', id: 'adm-fenetre-titre' }, m.titre(p)), h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Fermer', click: () => fenetre.close() })),
            h('div', { class: 'adm-fenetre-chercher' }, cherche, compte), corps,
            mediatheque && ajoutImage ? h('div', { class: 'adm-fenetre-pied' }, h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => { imagePour = p; fenetre.close(); ajoutImage.querySelector('[data-choisir]').click(); } }, 'Ajouter une image à la médiathèque')) : '');
        montrer();
        fenetre.showModal();
        const choisi = corps.querySelector('[aria-pressed="true"]');
        choisi?.scrollIntoView?.({ block: 'center' });
        // Au doigt, la recherche ouvrirait le clavier par-dessus les choix
        (window.matchMedia?.('(pointer: coarse)').matches ? choisi ?? fenetre.querySelector('.btn-close') : cherche).focus({ preventScroll: true });
    }
    fenetre.addEventListener('click', (e) => { if (e.target === fenetre) fenetre.close(); });
    fenetre.addEventListener('keydown', (e) => {
        const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!pas) return;
        const l = [fenetre.querySelector('[type=search]'), ...fenetre.querySelectorAll('[aria-pressed]')];
        const i = l.indexOf(document.activeElement);
        if (i < 0) return;
        e.preventDefault();
        l[i + pas]?.focus();
    });
    ajoutImage?.querySelector('input').addEventListener('change', (e) => {
        const p = imagePour;
        imagePour = null;
        if (!p || !e.target.value) return;
        m.ajouterMedia(e.target.value, e.target.dataset.titre || 'Image de la médiathèque');
        poser(p, e.target.value);
    });

    /** Sous le champ : longueur, retour à la valeur d'avant ou à celle du jeu. */
    function dessous(p) {
        const s = m.schemaDe(p);
        const v = m.lire(p);
        const change = estChange(p);
        const enListe = ['liste', 'textes'].includes(m.sorte(p));
        const defaire = () => m.retour(p)();
        const reprise = m.reprise(p);
        const longueurs = 'texte' === m.sorte(p) && s.maxLength && String(v ?? '').length > s.maxLength * 0.75;
        const enClair = undefined === reprise ? '' : court(m.dire(p, reprise), 30);
        return h('div', { class: 'adm-dessous', 'data-dessous': p },
            change && !m.estRang(p) && h('button', { type: 'button', class: 'btn btn-link', click: () => remettre(p, defaire, 'Changement annulé') }, enListe ? 'Annuler les changements de cette liste' : 'Annuler le changement'),
            undefined !== reprise && h('button', { type: 'button', class: 'btn btn-link', click: () => remettre(p, () => m.ecrire(p, copie(reprise)), 'Valeur du jeu remise') }, `Remettre la valeur du jeu${enClair ? ` : ${enClair}` : ''}`),
            longueurs && h('span', { class: 'adm-compteur' }, `${String(v).length} / ${s.maxLength}`));
    }

    /** Une liste change aussi quand la bonne réponse, cochée à côté de ses éléments, change. */
    const estChange = (p) => { const j = estSection(p) ? null : jugement(p); return m.changements().some((c) => m.dans(p, c) || (j && m.dans(j.p, c))); };
    /** Ce qui se coche à côté des éléments de cette liste, s'il y en a. */
    const jugement = (p) => { const j = m.juste(p); return j && m.jugee(j.p) ? j : null; };

    function champ(p) {
        if (m.jugee(p)) return null; // coché à côté de l'élément qu'il désigne
        const s = m.schemaDe(p);
        const g = m.sorte(p);
        const id = identifiant(p);
        const nom = ETAPE === p ? null : m.titre(p);
        const cache = m.secret(p) && !m.secret(parent(p)) && h('small', { class: 'adm-cache' }, 'caché aux joueurs');
        const aide = h('p', { class: 'form-text', id: `${id}-aide` }, s['x-navinum']?.ui?.aide ?? (m.designes(p) ? null : s.description) ?? ''); // désigné par son texte : l'aide sur le numéro ne sert plus
        const attributs = (classe) => ({ class: `${classe}${estChange(p) ? ' adm-change' : ''}`, 'data-champ': p });
        if (m.estPage(p) && 'liste' !== g) {
            return h('ul', { class: 'adm-rangees', 'data-champ': p }, h('li', { class: 'adm-rangee-reglage' }, ouvrir(p, m.titre(p), court(s.description ?? '', 130))));
        }
        if ('objet' === g) return h('fieldset', attributs('adm-groupe-reglages'), nom && h('legend', {}, nom), s.description && aide, m.props(p).map(champ));
        if ('liste' === g) return liste(p, nom, aide, cache);
        if ('textes' === g) return textes(p, nom, aide, cache);
        if ('oui' === g) {
            return h('div', attributs('adm-reglage'), h('div', { class: 'form-check' }, SAISIES.oui(p, s, m.lire(p)), h('label', { class: 'form-check-label', for: id }, nom)), aide, dessous(p));
        }
        const groupe = 'cases' === g || ('choix' === g && enBoutons(p));
        return h('div', attributs('adm-reglage'), groupe ? h('span', { class: 'form-label', id: `${id}-nom` }, nom, cache) : h('label', { class: 'form-label', for: id, id: `${id}-nom` }, nom, cache),
            SAISIES[g](p, s, m.lire(p)), h('p', { class: 'adm-erreur', role: 'alert', 'data-erreur': p }), dessous(p), aide);
    }

    const ouvrir = (p, nom, sous, cle = null) => h('button', { type: 'button', class: 'adm-ouvre', 'data-cle': cle, click: () => aller(p) }, h('strong', {}, nom), sous && h('small', {}, sous));

    // --- Listes ---------------------------------------------------------------------------------------------------------------

    const bouton = (nomIcone, nom, cle, click, plus = {}) => h('button', { type: 'button', class: 'adm-icone', 'data-cle': `${cle}`, 'aria-label': nom, title: nom.split(' « ')[0], click, ...plus }, icone(nomIcone));
    const genreDe = (l) => m.schemaDe(joindre(l, 0)).title ?? 'Élément';
    /** Nom d'un élément : ce qu'il contient, sinon son genre et son rang. */
    function nommer(e) {
        if (['liste', 'textes'].includes(m.sorte(parent(e))) && 'object' !== typeof m.lire(e)) return String(m.lire(e) ?? '').trim() || `${genreDe(parent(e))} ${Number(feuille(e)) + 1}`;
        return m.nom(e);
    }

    /** Un geste est fait : la page suit, « Annuler » le défait. `cible` : page à ouvrir ; `cle` : ce qui reprend le focus ;
     *  `neuve` : page de plus dans l'historique du navigateur. */
    function agir(texte, defaire, { cible = page, cle = null, neuve = false } = {}) {
        const ici = page;
        page = cible;
        if (page !== ici) preparer();
        dessiner();
        if (page !== ici) window.history[neuve ? 'pushState' : 'replaceState'](null, '', ancre(page));
        viser(cle);
        dire(texte, defaire && (() => {
            finirSaisies();
            defaire();
            page = ici;
            preparer();
            dessiner();
            window.history.replaceState(null, '', null === ici ? window.location.pathname + window.location.search : ancre(ici));
            viser(cle);
            dire('Annulé.');
        }));
    }
    const viser = (cle) => ([...zone.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === cle && !e.disabled) ?? zone.querySelector('[data-titre]'))?.focus({ preventScroll: true });

    function deplacer(l, de, a) {
        finirSaisies();
        const nom = nommer(joindre(l, de));
        const surLui = page === joindre(l, de);
        const defaire = m.deplacer(l, de, a);
        if (!defaire) { dire(a < 0 ? 'Déjà en premier.' : 'Déjà en dernier.'); return; }
        agir(`${cite(nom)} : place ${a + 1} sur ${m.lire(l).length}`, defaire, surLui ? { cible: joindre(l, a), cle: a > de ? 'descendre' : 'monter' } : { cle: `poignee:${joindre(l, a)}` });
    }
    function supprimer(e) {
        finirSaisies();
        const [l, rang, nom] = [parent(e), Number(feuille(e)), nommer(e)];
        const cible = page === e ? m.auDessus(e) : page;
        const defaire = m.retirer(e);
        const reste = m.lire(l)?.length ?? 0;
        agir(`${cite(nom)} supprimé`, defaire, { cible, cle: reste ? `retirer:${joindre(l, Math.min(rang, reste - 1))}` : `ajouter:${l}` });
    }
    function dupliquer(e) {
        finirSaisies();
        const [l, rang, nom] = [parent(e), Number(feuille(e)), nommer(e)];
        const copieDeE = joindre(l, rang + 1);
        agir(`${cite(nom)} dupliqué, juste en dessous`, m.dupliquer(e), page === e ? { cible: copieDeE, neuve: true } : { cle: `ouvrir:${copieDeE}` });
    }
    function ajouter(l) {
        finirSaisies();
        const { p, annuler } = m.ajouter(l);
        const surSaPage = m.estPage(p);
        agir(`Ajouté : ${genreDe(l).toLowerCase()} ${Number(feuille(p)) + 1}`, annuler, surSaPage ? { cible: p, neuve: true } : {});
        if (!surSaPage) [...zone.querySelectorAll('[data-rang]')].find((x) => x.dataset.element === p)?.querySelector('input, textarea, select, .adm-image button, .adm-choix-long')?.focus();
        else racine.scrollIntoView?.({ block: 'start' });
    }

    const poignee = (l, i) => h('button', {
        type: 'button', class: 'adm-icone adm-poignee', 'data-cle': `poignee:${joindre(l, i)}`, 'aria-label': `Déplacer ${cite(nommer(joindre(l, i)))}`, title: 'Glisser, ou flèches du clavier', 'aria-keyshortcuts': 'ArrowUp ArrowDown',
        keydown: (x) => {
            const pas = { ArrowUp: -1, ArrowDown: 1 }[x.key];
            if (!pas || x.altKey || x.ctrlKey || x.metaKey) return;
            x.preventDefault();
            deplacer(l, i, i + pas);
        },
    }, icone('grip-vertical'));
    const copier = (e) => bouton('copy', `Dupliquer ${cite(nommer(e))}`, `copier:${e}`, () => dupliquer(e), { class: 'adm-icone adm-dupliquer', disabled: !m.peutAjouter(parent(e)) });
    const corbeille = (e) => bouton('trash', `Supprimer ${cite(nommer(e))}`, `retirer:${e}`, () => supprimer(e), { class: 'adm-icone adm-corbeille', disabled: !m.peutRetirer(parent(e)) });

    /** Sous une liste : ajouter, et ce qu'elle peut contenir. */
    function pied(l) {
        const { min, max } = m.bornes(l);
        if (m.fixe(l)) return null;
        const n = m.lire(l)?.length ?? 0;
        return h('div', { class: 'adm-pied-liste' }, h('button', { type: 'button', class: 'adm-plus', 'data-cle': `ajouter:${l}`, disabled: !m.peutAjouter(l), click: () => ajouter(l) }, `Ajouter : ${genreDe(l).toLowerCase()}`),
            Number.isFinite(max) ? h('small', { class: 'text-secondary' }, `${n} sur ${max} au plus`) : min > 0 && n <= min && h('small', { class: 'text-secondary' }, `${min} au moins`));
    }
    /** La bonne réponse, cochée à côté de l'élément. */
    function coche(l, i, j) {
        if (!j?.permis(i)) return null;
        return h('label', { class: 'adm-juste' }, h('input', { type: j.plusieurs ? 'checkbox' : 'radio', class: 'form-check-input', name: identifiant(j.p), 'data-juste': l, value: String(i), checked: j.rangs().includes(i), 'aria-label': `${m.titre(j.p)} : ${nommer(joindre(l, i))}` }), h('span', { 'aria-hidden': 'true' }, m.titre(j.p)));
    }
    const sansReponse = (l, j) => (j && m.obligatoire(j.p) && m.lire(l)?.length && !j.rangs().length ? `À cocher : ${m.titre(j.p).toLowerCase()}.` : '');
    const manque = (l, j) => j && h('p', { class: 'adm-erreur', role: 'alert', 'data-erreur': j.p }, sansReponse(l, j));
    const cacheeAuxJoueurs = (j) => j && m.secret(j.p) && h('small', { class: 'adm-cache' }, `${m.titre(j.p).toLowerCase()} : cachée aux joueurs`);

    /** Une liste : ses éléments, chacun ouvre sa page ; ou ses éléments réglés sur place s'ils sont petits. */
    function liste(p, nom, aide, cache) {
        const v = m.lire(p) ?? [];
        const j = jugement(p);
        const tete = nom && h('h3', {}, nom, ' ', h('small', { class: 'text-secondary' }, String(v.length)), cache, cacheeAuxJoueurs(j));
        const vide = !v.length && h('p', { class: 'text-secondary' }, 'Rien pour l’instant.');
        const surPlace = m.surPlace(p);
        const elements = v.map((_, i) => {
            const e = joindre(p, i);
            if (surPlace) {
                return h('fieldset', { class: 'adm-sur-place', 'data-rang': i, 'data-element': e }, h('legend', { class: 'visually-hidden' }, `${genreDe(p)} ${i + 1}`),
                    v.length > 1 && poignee(p, i), h('div', { class: 'adm-sur-place-champs' }, m.props(e).map(champ)), coche(p, i, j), !m.fixe(p) && corbeille(e));
            }
            return h('li', { class: `adm-rangee-reglage${estChange(e) ? ' adm-change' : ''}`, 'data-rang': i, 'data-element': e }, v.length > 1 && poignee(p, i), h('span', { class: 'adm-rang-reglage', 'aria-hidden': 'true' }, String(i + 1)),
                vignette(m.vignette(e)), ouvrir(e, m.nom(e), m.resume(e), `ouvrir:${e}`), ...(m.fixe(p) ? [] : [copier(e), corbeille(e)]));
        });
        return h('div', { class: 'adm-groupe-reglages', 'data-champ': p }, tete, aide, vide, h(surPlace ? 'div' : 'ol', { class: surPlace ? null : 'adm-rangees', 'data-liste': p }, elements), manque(p, j), pied(p), dessous(p));
    }
    /** Une liste de textes ou de nombres, tous réglés sur place. */
    function textes(p, nom, aide, cache) {
        const v = m.lire(p) ?? [];
        const j = jugement(p);
        // Nombre imposé et bonne réponse cochée : l'ordre ne dit rien, une poignée gênerait
        const glissable = v.length > 1 && !(j && m.fixe(p));
        return h('fieldset', { class: `adm-reglage${estChange(p) ? ' adm-change' : ''}`, 'data-champ': p }, h('legend', { class: 'form-label' }, nom, cache, cacheeAuxJoueurs(j)), h('div', { 'data-liste': p }, v.map((x, i) => {
            const e = joindre(p, i);
            const saisi = SAISIES[m.sorte(e)](e, m.schemaDe(e), x);
            (saisi.matches('[data-c]') ? saisi : saisi.querySelector('[data-c]')).setAttribute('aria-label', `${m.schemaDe(e).title ?? nom} ${i + 1}`);
            return h('div', { class: 'adm-texte-de-liste', 'data-rang': i, 'data-element': e }, glissable && poignee(p, i), saisi, coche(p, i, j), !m.fixe(p) && corbeille(e));
        })), !v.length && h('p', { class: 'text-secondary' }, 'Rien pour l’instant.'), manque(p, j), pied(p), dessous(p), aide);
    }
    /** Chaque liste se glisse par ses poignées. La page est redessinée ensuite : SortableJS ne décide que de la place montrée. */
    function brancherGlisser() {
        tris.forEach((t) => t.destroy());
        tris = !Sortable ? [] : [...zone.querySelectorAll('[data-liste]')].filter((e) => e.querySelector(':scope > * > .adm-poignee')).map((e) => Sortable.create(e, {
            handle: '.adm-poignee', draggable: '[data-rang]', animation: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 120,
            forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6,
            ghostClass: 'adm-fantome', fallbackClass: 'adm-volant',
            onStart: finirSaisies,
            onEnd: ({ item }) => {
                const [de, a] = [Number(item.dataset.rang), [...e.children].filter((x) => x.matches('[data-rang]')).indexOf(item)];
                if (de !== a) deplacer(e.dataset.liste, de, a);
            },
        }));
    }

    // --- Page ouverte -----------------------------------------------------------------------------------------------------------

    function contenu() {
        const s = estSection(page) ? null : m.schemaDe(page);
        const cible = estSection(page) ? m.seul(page) : page;
        const fil = m.fil(page);
        const haut = fil.at(-1) ?? null;
        const el = m.estRang(page);
        const total = el ? m.lire(parent(page)).length : 0;
        const rang = el ? Number(feuille(page)) : 0;
        const voisin = (i, texte, nomIcone) => h('button', { type: 'button', class: 'btn btn-outline-secondary', disabled: i < 0 || i >= total, click: () => aller(joindre(parent(page), i)) }, 'chevron-left' === nomIcone && icone(nomIcone), ` ${texte} `, 'chevron-right' === nomIcone && icone(nomIcone));
        const description = estSection(page) ? cible && 'liste' !== m.sorte(cible) && m.schemaDe(cible).description : !el && 'liste' !== m.sorte(page) && s.description;
        const { essentiel, autres } = null !== cible && 'liste' === m.sorte(cible) ? { essentiel: null, autres: [] } : replies;
        const change = autres.filter(estChange);
        return [
            h('button', { type: 'button', class: 'btn btn-outline-secondary adm-retour', click: () => aller(haut) }, icone('chevron-left'), ` ${haut ? court(m.nom(haut), 28) : 'Sommaire'}`),
            fil.length > 0 && h('nav', { class: 'adm-fil', 'aria-label': 'Où je suis' }, h('ol', {}, fil.map((p) => h('li', {}, h('button', { type: 'button', class: 'btn btn-link', click: () => aller(p) }, court(m.nom(p), 34)))))),
            h('h2', { tabindex: -1, 'data-titre': true }, m.nom(page)),
            el && h('div', { class: 'adm-outils' }, h('span', { class: 'text-secondary' }, `${s.title ?? 'Élément'} ${rang + 1} sur ${total}`),
                total > 1 && bouton('arrow-up', 'Monter', 'monter', () => deplacer(parent(page), rang, rang - 1), { disabled: 0 === rang }), total > 1 && bouton('arrow-down', 'Descendre', 'descendre', () => deplacer(parent(page), rang, rang + 1), { disabled: rang === total - 1 }),
                ...(m.fixe(parent(page)) ? [] : [copier(page), corbeille(page)])),
            refus(),
            description && h('p', { class: 'text-secondary' }, description),
            essentiel ? essentiel.map(champ) : liste(cible, null, h('p', { class: 'form-text' }, m.schemaDe(cible).description ?? ''), null),
            autres.length > 0 && h('details', { class: 'adm-autres', open: change.length > 0 }, h('summary', {}, 'Autres réglages', h('small', {}, autres.map((p) => m.titre(p)).join(', '))), autres.map(champ)),
            total > 1 && h('nav', { class: 'adm-voisins', 'aria-label': 'Éléments voisins' }, voisin(rang - 1, 'Avant', 'chevron-left'), voisin(rang + 1, 'Après', 'chevron-right')),
        ];
    }

    /** Refus du serveur, rangé par section. */
    function refus() {
        if (!erreurs.length) return null;
        return h('div', { class: 'alert alert-danger', role: 'alert', tabindex: -1, 'data-refus': true }, h('p', { class: 'fw-semibold mb-1' }, 'Rien n’est enregistré : à corriger'),
            h('ul', { class: 'mb-0' }, erreurs.flatMap(({ section, messages }) => {
                const ou = { etape: '§portail', complet: null }[section] ?? (m.sections.includes(`§${section}`) ? `§${section}` : null);
                return messages.map((texte) => h('li', {}, texte, ou && ou !== m.sectionDe(page ?? ou) && [' ', h('button', { type: 'button', class: 'btn btn-link p-0', click: () => aller(ou) }, `Aller à « ${m.nom(ou)} »`)]));
            })));
    }

    function finirSaisies() {
        for (const ecrire of [...enAttente]) ecrire();
    }

    function dessiner() {
        finirSaisies();
        const deplie = page === dessinee && zone.querySelector('.adm-autres')?.open;
        dessinee = page;
        riches.forEach((r) => r.detruire());
        riches = [];
        racine.classList.toggle('adm-sur-page', null !== page);
        zone.replaceChildren(...(null === page ? [] : h('div', {}, ...contenu()).childNodes));
        if (deplie) zone.querySelector('.adm-autres')?.setAttribute('open', '');
        dessinerPlan();
        dessinerBarre();
        brancherTextes();
        brancherGlisser();
    }

    function brancherTextes() {
        const champs = [...zone.querySelectorAll('textarea[data-c]')].filter((e) => 'riche' === m.sorte(e.dataset.c));
        if (!champs.length) return;
        chargerTexte().then(({ monter }) => {
            for (const e of champs) {
                if (!e.isConnected || e.dataset.monte) continue;
                e.dataset.monte = '1';
                const s = m.schemaDe(e.dataset.c);
                riches.push(monter(e, { titre: m.titre(e.dataset.c), label: zone.querySelector(`label[for="${e.id}"]`), description: document.getElementById(`${e.id}-aide`), variables: s['x-navinum']?.variables ?? {}, max: s.options?.longueurMax, medias: donnees.medias, dialogue: dialogueTexte, enAttente }));
            }
        }).catch((erreur) => { console.error('Éditeur de texte indisponible', erreur); }); // la zone de texte, avec ses balises, suffit
    }

    /** Ouvre une page ; null : le sommaire (écran étroit). `historique` : l'adresse suit. */
    function aller(p, { historique = true, focus = true } = {}) {
        finirSaisies();
        page = null === p ? (etroit?.matches ? null : m.sections[0]) : m.pageDe(p);
        preparer();
        dessiner();
        if (historique) window.history.pushState(null, '', null === page ? window.location.pathname + window.location.search : ancre(page));
        if (!focus) return;
        racine.scrollIntoView?.({ block: 'start' });
        (null === page ? q : zone.querySelector('[data-titre]'))?.focus({ preventScroll: true });
        // Le sommaire seul défile : `scrollIntoView` arrêterait le défilement de la page, demandé juste avant
        const ici = plan.querySelector('[aria-current]');
        if (ici) plan.scrollTop = ici.offsetTop - plan.clientHeight / 2;
    }
    function preparer() {
        const cible = page && estSection(page) ? m.seul(page) : page;
        replies = null === page || (cible && 'liste' === m.sorte(cible)) ? null : m.repartir(page);
    }

    /** Ouvre la page d'un réglage et le montre. */
    function atteindre(cherche) {
        const p = m.jugee(cherche) ? joindre(parent(cherche), m.ui(cherche).designe) : cherche;
        aller(m.pageDe(p), { focus: false });
        let e = null;
        for (let ici = p; ici && !e; ici = parent(ici)) e = [...zone.querySelectorAll('[data-champ]')].find((x) => x.dataset.champ === ici) ?? null;
        if (!e) { zone.querySelector('[data-titre]')?.focus(); return; }
        const autres = e.closest('details');
        if (autres) autres.open = true;
        e.classList.add('adm-trouve');
        setTimeout(() => e.classList.remove('adm-trouve'), 2500);
        e.scrollIntoView?.({ block: 'center' });
        (e.querySelector('input:not([type="range"]), select, textarea:not(.d-none), [contenteditable], button') ?? e).focus({ preventScroll: true });
    }

    // --- Saisie -----------------------------------------------------------------------------------------------------------------

    /** Après une saisie : ce qui l'entoure suit, le champ n'est pas redessiné. */
    function suivre(p) {
        dessinerPlan();
        dessinerBarre();
        for (const e of zone.querySelectorAll('[data-champ]')) {
            if (m.dans(e.dataset.champ, p)) e.classList.toggle('adm-change', estChange(e.dataset.champ));
        }
        for (const e of zone.querySelectorAll('[data-dessous]')) if (m.dans(e.dataset.dessous, p)) e.replaceWith(dessous(e.dataset.dessous));
        // Un réglage qui désigne l'élément d'une liste voisine en montre le texte à jour
        for (const e of zone.querySelectorAll('select[data-c]')) {
            const l = e.dataset.c !== p && m.designes(e.dataset.c);
            if (l && l.length === [...e.options].filter((o) => '' !== o.value).length) l.forEach((c, i) => { [...e.options].find((o) => o.value === String(i)).textContent = c.nom; });
        }
        const titre = zone.querySelector('[data-titre]');
        if (titre) titre.textContent = m.nom(page);
    }

    /** Remet un réglage d'un clic ; « Annuler » rend ce qu'il y avait. */
    function remettre(p, faire, texte) {
        finirSaisies();
        const defaire = m.photo(p);
        faire();
        agir(texte, defaire);
        reprendre(p);
    }
    /** Pose une valeur et redessine : elle ne vient pas du clavier. */
    function poser(p, valeur) {
        finirSaisies();
        m.ecrire(p, valeur);
        dessiner();
        reprendre(p);
    }
    function reprendre(p) {
        ([...zone.querySelectorAll('[data-c], [data-coche]')].find((e) => (e.dataset.c ?? e.dataset.coche) === p) ?? zone.querySelector('[data-titre]'))?.focus({ preventScroll: true });
    }

    function lireSaisie(e) {
        const p = e.dataset.c;
        const g = m.sorte(p);
        if ('checkbox' === e.type) return e.checked;
        if ('SELECT' === e.tagName || 'radio' === e.type) return '' === e.value ? m.lire(p) : valeurs(p)[Number(e.value)].valeur;
        if ('nombre' === g) return '' === e.value ? null : Number(e.value);
        return e.value;
    }

    function saisir(e) {
        const { curseur, coche, juste, c } = e.dataset;
        if (juste) {
            const j = m.juste(juste);
            m.designer(juste, [...zone.querySelectorAll('[data-juste]')].filter((x) => x.dataset.juste === juste && x.checked).map((x) => Number(x.value)).sort((a, b) => a - b));
            const vide = [...zone.querySelectorAll('[data-erreur]')].find((x) => x.dataset.erreur === j.p);
            if (vide) vide.textContent = sansReponse(juste, j);
            suivre(juste);
        } else if (curseur) {
            m.ecrire(curseur, Number(e.value));
            zone.querySelector(`#${identifiant(curseur)}`).value = e.value;
            suivre(curseur);
        } else if (coche) {
            const cochees = [...zone.querySelectorAll('[data-coche]')].filter((x) => x.dataset.coche === coche);
            const connues = m.choix(m.schemaDe(joindre(coche, 0)));
            m.ecrire(coche, cochees.filter((x) => x.checked).map((x) => connues[Number(x.value)].valeur));
            suivre(coche);
        } else if (c && 'BUTTON' !== e.tagName) {
            const faux = [...zone.querySelectorAll('[data-erreur]')].find((x) => x.dataset.erreur === c);
            if (undefined !== e.dataset.json) {
                if (e.readOnly) return;
                let valeur;
                try { valeur = '' === e.value.trim() ? undefined : JSON.parse(e.value); } catch { faux.textContent = 'Ce JSON ne se lit pas : il n’est pas pris en compte.'; return; }
                faux.textContent = '';
                m.ecrire(c, valeur);
            } else {
                m.ecrire(c, lireSaisie(e));
                const reglette = 'number' === e.type && [...zone.querySelectorAll('[data-curseur]')].find((x) => x.dataset.curseur === c);
                if (reglette && '' !== e.value) reglette.value = e.value;
            }
            suivre(c);
        }
    }
    zone.addEventListener('input', (e) => { if (undefined === e.target.dataset?.json) saisir(e.target); });
    // Textes mis en forme : leur éditeur n'envoie que « change » ; JSON : lu quand on quitte le champ
    zone.addEventListener('change', (e) => { if (e.target.dataset?.monte || undefined !== e.target.dataset?.json) saisir(e.target); });
    choixImage.querySelector('input').addEventListener('change', (e) => poser(joindre(ETAPE, 'image'), e.target.value));

    // --- Enregistrement ---------------------------------------------------------------------------------------------------------

    const enregistrerBouton = h('button', { type: 'button', class: 'btn btn-primary', click: enregistrer }, 'Enregistrer');
    const compte = h('strong', { role: 'status' });
    barre.replaceChildren(h('div', { class: 'adm-publier' }, h('p', {}, compte, h('small', {}, 'Les visiteurs jouent toujours avec les réglages d’avant.')),
        h('button', { type: 'button', class: 'btn btn-outline-secondary', click: toutAnnuler }, 'Tout annuler'), enregistrerBouton));

    function dessinerBarre() {
        const n = m.changements().length;
        const texte = `${compter(n, 'changement')} pas encore ${n > 1 ? 'enregistrés' : 'enregistré'}`;
        barre.hidden = !n;
        if (compte.textContent !== texte) compte.textContent = texte;
    }

    function toutAnnuler() {
        finirSaisies();
        if (!window.confirm(`Annuler ${compter(m.changements().length, 'changement')} ?`)) return;
        taire();
        m.annuler();
        erreurs = [];
        aller(page && m.existe(page) ? page : null, { historique: false });
        dire('Tout est comme avant.');
    }

    async function enregistrer() {
        finirSaisies();
        if (envoi || !m.changements().length) return;
        // Un nombre hors de ses bornes, un JSON illisible : dit tout de suite. Le serveur vérifie tout.
        const faux = [...zone.querySelectorAll('input[type="number"]')].find((e) => !e.checkValidity());
        if (faux) { const replie = faux.closest('details'); if (replie) replie.open = true; faux.reportValidity(); return; }
        taire(); // un geste annulé pendant l'envoi serait perdu
        const illisible = [...zone.querySelectorAll('[data-erreur]')].find((e) => e.textContent);
        if (illisible) { illisible.scrollIntoView?.({ block: 'center' }); return; }
        envoi = true;
        enregistrerBouton.disabled = true;
        zone.inert = true; // rien ne se saisit pendant l'envoi : ce serait perdu
        const reponse = await envoyer(donnees.enregistrer, { _token: donnees.jeton, donnees: JSON.stringify({ ...m.aEnvoyer(), etat: etat.etat }) });
        envoi = false;
        enregistrerBouton.disabled = false;
        zone.inert = false;
        if (reponse.ok) {
            etat = reponse.page;
            erreurs = [];
            m.enregistre(etat);
            if (page && !m.existe(page)) page = m.sections[0];
            preparer();
            dessiner();
            dire('Enregistré. Les prochaines parties prennent ces réglages.');
            return;
        }
        erreurs = reponse.erreurs?.length ? reponse.erreurs : [{ section: 'complet', messages: [reponse.error ?? 'Pas enregistré : réessaie.'] }];
        if (null === page) page = m.sections[0];
        preparer();
        dessiner();
        const e = zone.querySelector('[data-refus]');
        e?.scrollIntoView?.({ block: 'center' });
        e?.focus({ preventScroll: true });
    }

    // --- Page entière -----------------------------------------------------------------------------------------------------------

    window.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && 's' === e.key) { e.preventDefault(); enregistrer(); } });
    window.addEventListener('beforeunload', (e) => { finirSaisies(); if (m.changements().length) e.preventDefault(); });
    const demandee = () => {
        let p = '';
        try { p = decodeURI(window.location.hash.slice(1)); } catch { /* adresse abîmée : la première page */ }
        return p && m.existe(p) ? p : null;
    };
    window.addEventListener('popstate', () => aller(demandee(), { historique: false }));
    etroit?.addEventListener?.('change', () => { if (null === page && !etroit.matches) aller(null, { historique: false, focus: false }); });

    racine.classList.add('adm-reglages-pret');
    aller(demandee(), { historique: false, focus: false });
}
