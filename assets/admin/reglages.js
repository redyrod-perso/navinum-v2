/*
 * Page « Réglages d'un jeu » de l'admin (#822) : une page à la fois, le sommaire à gauche. Tout est dessiné d'après le JSON Schema du
 * jeu (reglages-modele.js) ; rien n'est propre à un jeu.
 *
 * - Rien n'est enregistré avant « Enregistrer », qui envoie d'un coup la configuration et l'étape dans le portail. Le serveur vérifie tout.
 * - Pendant la frappe, le champ n'est jamais redessiné : seuls le sommaire, le titre de la page et la barre suivent.
 * - La page ouverte est dans l'adresse (`#contenu`, `#themes.0`) : le bouton Retour du navigateur revient à la page d'avant.
 *
 * Textes posés par `textContent`. Testé dans assets/lib/navinum-api/tests/reglages-admin.test.cjs.
 */
import { compter, h, insecable, requete } from './musee.js';
import { copie, court, creerModele, estSection, ETAPE, feuille, joindre, nu, parent } from './reglages-modele.js';
import { MASQUE } from './schema.js';

/** Au-delà, un choix se fait dans une liste déroulante. */
const BOUTONS_MAX = 4;
const RESULTATS_MAX = 25;
const FRAPPE = 150;

const ancre = (p) => `#${encodeURI(p)}`;
const identifiant = (p) => `r-${p.replace(/[^\w-]/g, (c) => `_${c.codePointAt(0)}`)}`;
const icone = (nom) => h('i', { class: `bi bi-${nom}`, 'aria-hidden': 'true' });

/** `chargerTexte` : l'éditeur des textes mis en forme (tests). */
export function monterReglages(racine, donnees, { envoyer = requete, chargerTexte = () => import('./texte-editeur.js') } = {}) {
    const m = creerModele(donnees);
    const $ = (nom) => racine.querySelector(`[data-${nom}]`);
    const [plan, zone, barre, message, choixImage, dialogueTexte] = ['plan', 'regler', 'barre', 'message', 'choix-image', 'texte-image'].map($);
    const etroit = window.matchMedia?.('(max-width: 767.98px) and (orientation: portrait)');

    let etat = donnees.page;
    let page = null; // null, sur un écran étroit : le sommaire
    let replies = null; // réglages repliés de la page ouverte : calculés à son ouverture, ils ne bougent pas pendant la saisie
    let erreurs = [];
    let envoi = false;
    let minuteur = 0;
    let frappe = 0;
    let riches = [];
    const enAttente = new Set(); // textes mis en forme dont la dernière frappe n'est pas encore écrite

    const source = (image) => {
        if (!image) return null;
        if (/^(\/|https?:)/.test(image)) return image;
        try { return new URL(image, donnees.images).href; } catch { return null; } // jeu qui n'est pas hébergé par Navinum
    };
    const vignette = (image, classe = 'adm-etape-image') => {
        const src = source(image);
        const img = src && h('img', { class: classe, src, alt: '', loading: 'lazy' });
        img?.addEventListener('error', () => img.remove());
        return img;
    };

    function dire(texte) {
        clearTimeout(minuteur);
        message.replaceChildren(h('span', {}, insecable(texte)));
        minuteur = setTimeout(() => message.replaceChildren(), 6000);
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
            const image = m.image(p);
            if (enBoutons(p)) {
                return h('div', { class: 'adm-choix', role: 'radiogroup', 'aria-labelledby': `${identifiant(p)}-nom`, 'aria-describedby': `${identifiant(p)}-aide` },
                    liste.map((c, i) => h('label', {}, h('input', { type: 'radio', class: 'form-check-input', name: identifiant(p), id: i ? null : identifiant(p), 'data-c': p, value: String(i), checked: c.valeur === v }), c.nom)));
            }
            return h('div', { class: 'adm-image' }, h('span', { 'data-montre': p }, vignette(image, 'adm-image-montree')), options(p, liste, v));
        },
        cases: (p, s, v) => h('div', { class: 'adm-choix', role: 'group', 'aria-labelledby': `${identifiant(p)}-nom`, 'aria-describedby': `${identifiant(p)}-aide` },
            m.choix(m.schemaDe(joindre(p, 0))).map((c, i) => h('label', {}, h('input', { type: 'checkbox', class: 'form-check-input', id: i ? null : identifiant(p), 'data-coche': p, value: String(i), checked: [v].flat().includes(c.valeur) }), c.nom))),
        image: (p, s, v) => h('div', { class: 'adm-image' }, h('span', { 'data-montre': p }, vignette(m.image(p), 'adm-image-montree')), options(p, valeurs(p), v ?? '')),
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

    /** Sous le champ : longueur, retour à la valeur d'avant ou à celle du jeu. */
    function dessous(p) {
        const s = m.schemaDe(p);
        const v = m.lire(p);
        const change = m.changements().some((c) => m.dans(p, c));
        const reprise = m.reprise(p);
        const longueurs = 'texte' === m.sorte(p) && s.maxLength && String(v ?? '').length > s.maxLength * 0.75;
        const enClair = undefined === reprise ? '' : court(m.dire(p, reprise), 30);
        return h('div', { class: 'adm-dessous', 'data-dessous': p },
            change && !m.estRang(p) && h('button', { type: 'button', class: 'btn btn-link', click: () => poser(p, copie(m.avant(p))) }, 'Annuler le changement'),
            undefined !== reprise && h('button', { type: 'button', class: 'btn btn-link', click: () => poser(p, copie(reprise)) }, `Remettre la valeur du jeu${enClair ? ` : ${enClair}` : ''}`),
            longueurs && h('span', { class: 'adm-compteur' }, `${String(v).length} / ${s.maxLength}`));
    }

    const estChange = (p) => m.changements().some((c) => m.dans(p, c));

    function champ(p) {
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

    const ouvrir = (p, nom, sous) => h('button', { type: 'button', class: 'adm-ouvre', click: () => aller(p) }, h('strong', {}, nom), sous && h('small', {}, sous));

    /** Une liste : ses éléments, chacun ouvre sa page ; ou ses éléments réglés sur place s'ils sont petits. */
    function liste(p, nom, aide, cache) {
        const v = m.lire(p) ?? [];
        const tete = nom && h('h3', {}, nom, ' ', h('small', { class: 'text-secondary' }, String(v.length)), cache);
        const vide = !v.length && h('p', { class: 'text-secondary' }, 'Rien pour l’instant.');
        if (m.surPlace(p)) {
            return h('div', { class: 'adm-groupe-reglages', 'data-champ': p }, tete, aide, vide, v.map((_, i) => {
                const e = joindre(p, i);
                return h('fieldset', { class: 'adm-sur-place' }, h('legend', { class: 'visually-hidden' }, `${m.schemaDe(e).title ?? 'Élément'} ${i + 1}`), m.props(e).map(champ));
            }));
        }
        return h('div', { class: 'adm-groupe-reglages', 'data-champ': p }, tete, aide, vide, h('ol', { class: 'adm-rangees' }, v.map((_, i) => {
            const e = joindre(p, i);
            return h('li', { class: `adm-rangee-reglage${estChange(e) ? ' adm-change' : ''}` }, h('span', { class: 'adm-rang-reglage', 'aria-hidden': 'true' }, String(i + 1)), vignette(m.vignette(e)), ouvrir(e, m.nom(e), m.resume(e)));
        })), dessous(p));
    }
    /** Une liste de textes ou de nombres, tous réglés sur place. */
    function textes(p, nom, aide, cache) {
        const v = m.lire(p) ?? [];
        return h('fieldset', { class: `adm-reglage${estChange(p) ? ' adm-change' : ''}`, 'data-champ': p }, h('legend', { class: 'form-label' }, nom, cache), v.map((x, i) => {
            const e = joindre(p, i);
            const saisi = SAISIES[m.sorte(e)](e, m.schemaDe(e), x);
            (saisi.matches('[data-c]') ? saisi : saisi.querySelector('[data-c]')).setAttribute('aria-label', `${m.schemaDe(e).title ?? nom} ${i + 1}`);
            return h('div', { class: 'adm-texte-de-liste' }, saisi);
        }), !v.length && h('p', { class: 'text-secondary' }, 'Rien pour l’instant.'), dessous(p), aide);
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
            el && h('p', { class: 'text-secondary' }, `${s.title ?? 'Élément'} ${rang + 1} sur ${total}`),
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
        riches.forEach((r) => r.detruire());
        riches = [];
        racine.classList.toggle('adm-sur-page', null !== page);
        zone.replaceChildren(...(null === page ? [] : h('div', {}, ...contenu()).childNodes));
        dessinerPlan();
        dessinerBarre();
        brancherTextes();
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
    function atteindre(p) {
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
        const montre = [...zone.querySelectorAll('[data-montre]')].find((e) => e.dataset.montre === p);
        montre?.replaceChildren(...[vignette(m.image(p), 'adm-image-montree')].filter(Boolean));
        // Un réglage qui désigne l'élément d'une liste voisine en montre le texte à jour
        for (const e of zone.querySelectorAll('select[data-c]')) {
            const l = e.dataset.c !== p && m.designes(e.dataset.c);
            if (l && l.length === [...e.options].filter((o) => '' !== o.value).length) l.forEach((c, i) => { [...e.options].find((o) => o.value === String(i)).textContent = c.nom; });
        }
        const titre = zone.querySelector('[data-titre]');
        if (titre) titre.textContent = m.nom(page);
    }

    /** Pose une valeur et redessine : elle ne vient pas du clavier. */
    function poser(p, valeur) {
        m.ecrire(p, valeur);
        dessiner();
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
        const { curseur, coche, c } = e.dataset;
        if (curseur) {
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
        message.replaceChildren(); // « Enregistré » d'avant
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
