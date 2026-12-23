/*
 * Champs « texte mis en forme » (`"format": "navinum-texte"`, #578) dans le formulaire de configuration (#580).
 *
 * Le champ de json-editor reste une zone de texte, qui porte la valeur (balises comprises) ; quand Tiptap est chargé
 * (texte-editeur.js), son éditeur se place devant elle et y écrit. S'il ne se charge pas, la zone de texte reste
 * utilisable telle quelle. Confort de saisie seulement : c'est le serveur qui nettoie le texte à l'enregistrement
 * (App\Service\TexteMisEnForme), puis la librairie à l'affichage.
 *
 * Ce module n'importe rien (testé dans assets/lib/navinum-api/tests/texte-admin.test.cjs).
 */

/** Balises retirées avec leur contenu : mêmes que `TexteMisEnForme::RETIREES` côté serveur. */
const RETIREES = 'script, style, svg, math, template, iframe, object, embed, noscript, noembed, noframes, textarea, title, select, xmp, plaintext, canvas, audio, video';

const MARQUES = [['bold', 'strong'], ['italic', 'em']];
const LISTES = { bulletList: 'ul', orderedList: 'ol' };

const texteHtml = (t) => t.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attributHtml = (t) => t.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;').replace(/"/g, '&quot;');

function enLigne(noeuds = []) {
    let html = '';
    const ouvertes = [];
    const fermerJusqua = (n) => { while (ouvertes.length > n) html += `</${ouvertes.pop()}>`; };
    for (const noeud of noeuds) {
        const voulues = MARQUES.filter(([nom]) => noeud.marks?.some((m) => m.type === nom)).map(([, balise]) => balise);
        let communes = 0;
        while (communes < ouvertes.length && ouvertes[communes] === voulues[communes]) communes += 1;
        fermerJusqua(communes);
        for (const balise of voulues.slice(communes)) {
            html += `<${balise}>`;
            ouvertes.push(balise);
        }
        if ('text' === noeud.type) html += texteHtml(noeud.text);
        else if ('hardBreak' === noeud.type) html += '<br>';
        else if ('imageMediatheque' === noeud.type) html += `<img data-media="${attributHtml(noeud.attrs.media)}" alt="${attributHtml(noeud.attrs.alt)}">`;
    }
    fermerJusqua(0);
    return html;
}

const blocs = (noeuds = []) => noeuds.map((noeud) => {
    if ('paragraph' === noeud.type) return noeud.content?.length ? `<p>${enLigne(noeud.content)}</p>` : '';
    const balise = LISTES[noeud.type];
    return balise ? `<${balise}>${(noeud.content ?? []).map(element).join('')}</${balise}>` : '';
}).join('');

/** `<li>texte</li>` pour un seul paragraphe (suivi ou non d'une liste) : l'éditeur, lui, met toujours un paragraphe. */
function element(li) {
    const [premier, ...suite] = li.content ?? [];
    const seul = 'paragraph' === premier?.type && !suite.some((n) => 'paragraph' === n.type);
    return `<li>${seul ? enLigne(premier.content) + blocs(suite) : blocs(li.content)}</li>`;
}

/**
 * Document de l'éditeur (`editor.getJSON()`) en valeur du champ : seulement les balises permises, écrites comme le fait
 * le serveur. Les paragraphes vides, sans hauteur dans le jeu, ne sont pas gardés ; un document vide donne ''.
 */
export const versTexte = (document) => blocs(document.content);

/** Longueur du texte sans ses balises, en caractères : ce que mesurent `minLength` et `maxLength` côté serveur. */
export function longueur(valeur, Analyseur = globalThis.DOMParser) {
    if (!/[<&]/.test(valeur)) return [...valeur].length;
    const { body } = new Analyseur().parseFromString(`<!DOCTYPE html><body>${valeur}`, 'text/html');
    body.querySelectorAll(RETIREES).forEach((e) => e.remove());
    return [...body.textContent].length;
}

/** Contrôle de json-editor : longueurs du texte sans balises, avant l'envoi (le serveur les vérifie aussi). */
export function validerLongueur(schema, valeur, chemin) {
    const { texteMisEnForme, longueurMin, longueurMax } = schema.options ?? {};
    if (true !== texteMisEnForme || 'string' !== typeof valeur) return [];
    const n = longueur(valeur);
    if (longueurMax !== undefined && n > longueurMax) return [{ path: chemin, property: 'maxLength', message: `Au plus ${longueurMax} caractère(s), ${n} écrit(s)` }];
    if (longueurMin !== undefined && n < longueurMin) return [{ path: chemin, property: 'minLength', message: `Au moins ${longueurMin} caractère(s), ${n} écrit(s)` }];
    return [];
}

/** Remplace un élément par ses enfants. */
const defaire = (e) => e.replaceWith(...e.childNodes);

/** Paragraphes de liste de Word (`mso-list: l0 level1`, puce écrite dans le texte) en vraies listes. */
function listesDeWord(page) {
    let pile = []; // listes ouvertes, de la plus haute à la plus profonde
    let racine = null;
    for (const p of [...page.querySelectorAll('p[style*="mso-list" i]')]) {
        const niveau = Number(/mso-list:[^;]*level(\d+)/i.exec(p.getAttribute('style'))?.[1] ?? 0);
        if (!niveau) continue;
        const marque = p.querySelector('[style*="mso-list" i]');
        const type = /^\s*\(?(\d{1,3}|[a-z]{1,4})[.)]/i.test(marque?.textContent ?? '') ? 'ol' : 'ul';
        marque?.remove();
        if (!racine || p.previousElementSibling !== racine) pile = [];
        while (pile.length && (pile.at(-1).niveau > niveau || (pile.at(-1).niveau === niveau && pile.at(-1).liste.localName !== type))) pile.pop();
        if (pile.at(-1)?.niveau !== niveau) {
            const liste = page.createElement(type);
            const parent = pile.at(-1);
            if (parent) {
                parent.liste.lastElementChild.append(liste);
            } else {
                p.before(liste);
                racine = liste;
            }
            pile.push({ niveau, liste });
        }
        const li = page.createElement('li');
        li.append(...p.childNodes);
        pile.at(-1).liste.append(li);
        p.remove();
    }
}

/**
 * Nettoie ce qui est collé depuis un traitement de texte ou une page web, avant que l'éditeur n'en garde les balises
 * qu'il connaît : listes de Word, gras et italique écrits en style, titres en gras, paragraphes vides, images retirées.
 *
 * @returns {{html: string, images: number}} `images` : nombre d'images retirées (elles viennent de la médiathèque)
 */
export function nettoyerCollage(html, Analyseur = globalThis.DOMParser) {
    if (html.includes('data-pm-slice')) return { html, images: 0 }; // copié depuis un éditeur comme celui-ci
    const page = new Analyseur().parseFromString(html, 'text/html'); // document inerte
    const { body } = page;
    body.querySelectorAll(`${RETIREES}, meta, link`).forEach((e) => e.remove());
    const etrangeres = [...body.querySelectorAll('img')].filter((img) => !img.hasAttribute('data-media'));
    etrangeres.forEach((img) => img.remove());

    listesDeWord(page);
    // Du plus profond au plus haut : un élément défait garde ses enfants déjà traités
    for (const e of [...body.querySelectorAll('*')].reverse()) {
        const style = e.getAttribute('style') ?? '';
        const nom = e.localName;
        const graisse = /font-weight:\s*(\w+)/i.exec(style)?.[1].toLowerCase();
        const penche = /font-style:\s*(\w+)/i.exec(style)?.[1].toLowerCase();
        const gras = graisse ? /^(bold|bolder|[6-9]00)$/.test(graisse) : ['b', 'strong'].includes(nom);
        const italique = penche ? ['italic', 'oblique'].includes(penche) : ['i', 'em'].includes(nom);
        const titre = /^h[1-6]$/.test(nom);
        for (const { name } of [...e.attributes]) if (!['data-media', 'alt'].includes(name)) e.removeAttribute(name);
        if (titre || 'p' === nom || ['span', 'font', 'a', 'u', 'b', 'strong', 'i', 'em'].includes(nom)) {
            for (const [voulu, balise] of [[italique, 'em'], [gras || titre, 'strong']]) {
                if (!voulu || !e.textContent.trim()) continue;
                const marque = page.createElement(balise);
                marque.append(...e.childNodes);
                e.append(marque);
            }
        }
        if (titre) {
            const p = page.createElement('p');
            p.append(...e.childNodes);
            e.replaceWith(p);
        } else if (!['p', 'br', 'ul', 'ol', 'li', 'img', 'strong', 'em', 'div', 'table', 'tbody', 'thead', 'tr', 'td', 'th', 'blockquote'].includes(nom) || (['strong', 'em'].includes(nom) && (graisse || penche))) {
            defaire(e);
        }
    }
    for (const p of [...body.querySelectorAll('p')]) {
        if (!p.textContent.trim() && !p.querySelector('img')) p.remove();
    }
    // Lignes vides entre deux blocs (Google Docs, fin de sélection de Chrome)
    for (const br of [...body.querySelectorAll('br')]) {
        if ([br.previousSibling, br.nextSibling].some((v) => ['p', 'ul', 'ol', 'div'].includes(v?.localName))) br.remove();
    }
    const commentaires = page.createTreeWalker(body, 128); // NodeFilter.SHOW_COMMENT
    const inutiles = [];
    while (commentaires.nextNode()) inutiles.push(commentaires.currentNode);
    inutiles.forEach((c) => c.remove());
    return { html: body.innerHTML, images: etrangeres.length };
}

/** Éditeurs dont la dernière frappe n'est pas encore écrite dans la configuration. */
const enAttente = new Set();

/** Écrit tout de suite les frappes en attente : à appeler avant de lire la configuration. */
export function finirSaisies() {
    for (const ecrire of [...enAttente]) ecrire();
}

/**
 * Apprend les textes mis en forme à json-editor : à appeler une fois, avant de construire les formulaires.
 *
 * @param {Function} JSONEditor
 * @param {Object} options
 * @param {Array<{id: string, titre: string, adresse: string, alt: string}>} options.medias - Images de la médiathèque
 * @param {HTMLDialogElement} options.dialogue - Choix d'une image et de son texte de remplacement
 * @param {function(): Promise<{monter: Function}>} [options.charger] - Charge l'éditeur (tests)
 */
export function brancherTextes(JSONEditor, { medias, dialogue, charger = () => import('./texte-editeur.js') }) {
    const { editors, resolvers, custom_validators: controles } = JSONEditor.defaults;

    editors.navinumTexte = class extends editors.string {
        afterInputReady() {
            super.afterInputReady();
            charger().then(({ monter }) => {
                if (this.riche || !this.input?.isConnected) return; // élément supprimé entre-temps
                this.riche = monter(this.input, {
                    titre: this.getTitle(),
                    label: this.label,
                    description: this.description,
                    variables: this.schema['x-navinum']?.variables ?? {},
                    max: this.options.longueurMax,
                    medias,
                    dialogue,
                    enAttente,
                });
                this.riche.modifiable(!this.input.disabled);
            }).catch((erreur) => {
                console.error('Éditeur de texte indisponible', erreur);
                if (!this.input?.isConnected || this.input.parentNode.querySelector('[data-texte-secours]')) return;
                const note = document.createElement('p');
                note.className = 'form-text';
                note.dataset.texteSecours = '';
                note.textContent = 'La mise en forme n’a pas pu se charger. Écrivez ici avec les balises <p>, <strong>, <em>, <ul>, <ol> et <li> ; le serveur vérifie le texte à l’enregistrement.';
                this.input.after(note);
            });
        }

        setValue(valeur, initial, modele) {
            const retour = super.setValue(valeur, initial, modele);
            this.riche?.montrer(this.input.value);
            return retour;
        }

        enable() {
            super.enable();
            this.riche?.modifiable(!this.input.disabled);
        }

        disable(toujours) {
            super.disable(toujours);
            this.riche?.modifiable(false);
        }

        showValidationErrors(erreurs) {
            super.showValidationErrors(erreurs);
            this.riche?.signaler(erreurs.some((e) => e.path === this.path) ? this.input.errmsg : null);
        }

        destroy() {
            this.riche?.detruire();
            this.riche = null;
            super.destroy();
        }
    };
    resolvers.unshift((schema) => (true === schema.options?.texteMisEnForme ? 'navinumTexte' : undefined));
    controles.push(validerLongueur);
}
