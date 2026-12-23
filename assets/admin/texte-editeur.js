/*
 * Éditeur d'un texte mis en forme (#580) : Tiptap (MIT, servi par Navinum) réduit au gras, à l'italique, aux listes et
 * aux images de la médiathèque. Chargé par texte.js seulement si le formulaire a un tel champ.
 *
 * La zone de texte du formulaire garde la valeur ; l'éditeur l'y écrit peu après la frappe, ou en quittant le champ. Un
 * texte qu'on n'a pas modifié (ou qu'on a rétabli) y reste écrit exactement comme avant : « repris du manifeste » reste vrai.
 *
 * Clavier : la touche Tab sort toujours de l'éditeur (elle ne décale pas les listes) ; la barre se parcourt aux flèches.
 */
import { Editor, Node } from '@tiptap/core';
import { Bold } from '@tiptap/extension-bold';
import { Document } from '@tiptap/extension-document';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Italic } from '@tiptap/extension-italic';
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Text } from '@tiptap/extension-text';
import { UndoRedo } from '@tiptap/extensions/undo-redo';
import { closeHistory } from '@tiptap/pm/history';
import { longueur, nettoyerCollage, versTexte } from './texte.js';

const DELAI = 300;
let compteur = 0;

const creer = (balise, attributs = {}, ...enfants) => {
    const e = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) e.setAttribute(nom, valeur);
    e.append(...enfants);
    return e;
};

/** Image de la médiathèque : identifiant et texte de remplacement ; l'adresse, jamais enregistrée, vient du catalogue. */
const ImageMediatheque = Node.create({
    name: 'imageMediatheque',
    group: 'inline',
    inline: true,
    draggable: true,
    addOptions: () => ({ medias: new Map(), modifier: () => false }),
    addAttributes: () => ({
        media: { default: '', parseHTML: (e) => (e.getAttribute('data-media') ?? '').trim().toLowerCase(), renderHTML: ({ media }) => ({ 'data-media': media }) },
        alt: { default: '', parseHTML: (e) => (e.getAttribute('alt') ?? '').trim() },
    }),
    parseHTML: () => [{ tag: 'img[data-media]' }],
    renderHTML: ({ HTMLAttributes }) => ['img', HTMLAttributes],
    addKeyboardShortcuts() {
        return { Enter: () => this.editor.isActive(this.name) && this.options.modifier() };
    },
    addNodeView() {
        return ({ node }) => {
            const media = this.options.medias.get(node.attrs.media);
            const dom = creer('span', { class: 'nv-texte-image' });
            if (media) dom.append(creer('img', { src: media.adresse, alt: node.attrs.alt, draggable: 'false' }));
            else dom.append(creer('span', { class: 'text-danger' }, 'Image absente de la médiathèque'));
            dom.append(creer('span', { class: `small ${node.attrs.alt ? 'text-secondary' : 'text-danger'}`, 'aria-hidden': 'true' }, node.attrs.alt || 'Texte de remplacement manquant'));
            dom.addEventListener('dblclick', () => this.options.modifier());
            return { dom };
        };
    },
});

/**
 * Choix d'une image et de son texte de remplacement, obligatoire (contrôles du navigateur).
 *
 * @returns {Promise<?{media: string, alt: string}>} null si l'on ferme sans valider
 */
function choisirImage(dialogue, medias, actuelle) {
    const liste = dialogue.querySelector('[data-images]');
    const alt = dialogue.querySelector('[data-alt]');
    const fermer = dialogue.querySelector('[data-fermer]');
    dialogue.querySelector('[data-titre]').textContent = actuelle ? 'Modifier l’image' : 'Insérer une image';
    dialogue.querySelector('[data-valider]').textContent = actuelle ? 'Modifier' : 'Insérer';
    dialogue.querySelector('[data-vide]').hidden = medias.length > 0;
    let propose = ''; // texte de remplacement repris de la médiathèque : suit l'image tant qu'on ne l'a pas changé
    liste.replaceChildren(...medias.map((m) => {
        const radio = creer('input', { type: 'radio', name: 'media', value: m.id, required: '', class: 'form-check-input' });
        radio.checked = m.id === actuelle?.media;
        radio.addEventListener('change', () => {
            if ('' !== alt.value.trim() && alt.value !== propose) return;
            alt.value = propose = m.alt;
            alt.setCustomValidity('');
        });
        return creer('label', { class: 'nv-texte-choix' }, creer('img', { src: m.adresse, alt: '', loading: 'lazy' }), creer('span', { class: 'small text-break' }, radio, ` ${m.titre}`));
    }));
    alt.value = actuelle?.alt ?? '';
    const verifier = () => alt.setCustomValidity('' !== alt.value && '' === alt.value.trim() ? 'Décrivez l’image en quelques mots.' : '');
    const annuler = () => dialogue.close('');
    verifier();
    alt.addEventListener('input', verifier);
    fermer.addEventListener('click', annuler);
    return new Promise((resolve) => {
        dialogue.addEventListener('close', () => {
            alt.removeEventListener('input', verifier);
            fermer.removeEventListener('click', annuler);
            const media = liste.querySelector('input:checked')?.value;
            resolve('ok' === dialogue.returnValue && media ? { media, alt: alt.value.trim() } : null);
        }, { once: true });
        dialogue.returnValue = '';
        dialogue.showModal();
    });
}

/**
 * Place l'éditeur devant la zone de texte `champ`, qui reste la valeur du formulaire.
 *
 * @param {HTMLTextAreaElement} champ
 * @param {{titre: string, label: ?HTMLElement, description: ?HTMLElement, variables: Object<string, string>, max: ?number, medias: Array, dialogue: HTMLDialogElement, enAttente: Set<Function>}} options
 */
export function monter(champ, { titre, label, description, variables, max, medias, dialogue, enAttente }) {
    const id = `nv-texte-${compteur += 1}`;
    const zone = creer('div', { id });
    const barre = creer('div', { class: 'nv-texte-barre', role: 'toolbar', 'aria-label': `Mise en forme : ${titre}`, 'aria-controls': id });
    const compte = creer('span', { id: `${id}-compte` });
    const annonce = creer('span', { role: 'status' });
    const pied = creer('div', { class: 'nv-texte-pied small text-secondary' }, compte, annonce);
    const cadre = creer('div', { class: 'nv-texte' }, barre, zone, pied);
    const catalogue = new Map(medias.map((m) => [m.id, m]));
    const decrit = [description, compte].filter(Boolean);
    if (description) description.id ||= `${id}-aide`;
    if (label) label.id ||= `${id}-label`;
    const nom = label ? { 'aria-labelledby': label.id } : { 'aria-label': titre };

    const annoncer = (message) => { annonce.textContent = message; };
    const refuserFichiers = (transfert) => {
        if (!transfert?.files?.length || transfert.types.includes('text/html')) return false;
        annoncer('Une image s’ajoute avec le bouton Image, depuis la médiathèque.');
        return true;
    };

    let source = champ.value; // le texte tel qu'il a été donné…
    let depart = null; // … et le document qu'il a produit
    let minuteur = null;
    let depasse = false;
    const editor = new Editor({
        element: zone,
        content: source,
        enablePasteRules: false,
        extensions: [
            Document, Paragraph, Text, Bold, Italic, HardBreak, BulletList, OrderedList, UndoRedo,
            // Sans décalage par Tab : la touche doit toujours permettre de sortir du champ
            ListItem.extend({ addKeyboardShortcuts() { return { Enter: () => this.editor.commands.splitListItem(this.name) }; } }),
            ImageMediatheque.configure({ medias: catalogue, modifier: () => { image(); return true; } }),
        ],
        editorProps: {
            attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-describedby': decrit.map((e) => e.id).join(' '), ...nom },
            transformPastedHTML(html) {
                const propre = nettoyerCollage(html);
                annoncer(propre.images ? 'Les images collées ne sont pas gardées : ajoutez-les avec le bouton Image, depuis la médiathèque.' : '');
                return propre.html;
            },
            handlePaste: (vue, e) => refuserFichiers(e.clipboardData),
            handleDrop(vue, e, tranche, deplacement) {
                const refuse = !deplacement && refuserFichiers(e.dataTransfer);
                if (refuse) e.preventDefault(); // sinon le navigateur ouvre le fichier à la place de la page
                return refuse;
            },
        },
    });
    depart = editor.state.doc;

    // --- Valeur : la zone de texte du formulaire ---
    const actuel = () => (editor.state.doc.eq(depart) ? source : versTexte(editor.getJSON()));
    const ecrire = () => {
        clearTimeout(minuteur);
        enAttente.delete(ecrire);
        const texte = actuel();
        if (texte === champ.value) return;
        champ.value = texte;
        champ.dispatchEvent(new Event('change', { bubbles: true })); // lu par json-editor
    };
    const compter = () => {
        const n = longueur(actuel());
        const trop = undefined !== max && n > max;
        compte.textContent = undefined === max ? `${n} caractère(s)` : `${n} / ${max} caractères${trop ? ` : ${n - max} de trop` : ''}`;
        compte.classList.toggle('text-danger', trop);
        compte.classList.toggle('fw-semibold', trop);
        // Annoncé au lecteur d'écran au passage de la limite, pas à chaque frappe
        if (trop !== depasse) annoncer(trop ? 'Texte trop long.' : '');
        depasse = trop;
    };

    // --- Barre d'outils : un seul arrêt de tabulation, flèches, Début, Fin ---
    const outils = [];
    const outil = (icone, texte, action, { actif, possible, raccourci } = {}) => {
        const b = creer('button', { type: 'button', class: 'btn btn-outline-secondary', title: raccourci ? `${texte} (${raccourci})` : texte, 'aria-label': texte }, creer('i', { class: `bi bi-${icone}`, 'aria-hidden': 'true' }));
        b.addEventListener('mousedown', (e) => e.preventDefault()); // la sélection reste dans le texte
        b.addEventListener('click', (e) => {
            if ('true' === b.getAttribute('aria-disabled')) return;
            action();
            if (e.detail > 0) editor.commands.focus(); // souris ou doigt ; au clavier, on reste dans la barre
        });
        outils.push({ b, actif, possible });
        barre.append(b);
        return b;
    };
    const chaine = () => editor.chain();
    outil('type-bold', 'Gras', () => chaine().toggleBold().run(), { actif: () => editor.isActive('bold'), raccourci: 'Ctrl+B' });
    outil('type-italic', 'Italique', () => chaine().toggleItalic().run(), { actif: () => editor.isActive('italic'), raccourci: 'Ctrl+I' });
    outil('list-ul', 'Liste à puces', () => chaine().toggleBulletList().run(), { actif: () => editor.isActive('bulletList'), raccourci: 'Ctrl+Maj+8' });
    outil('list-ol', 'Liste numérotée', () => chaine().toggleOrderedList().run(), { actif: () => editor.isActive('orderedList'), raccourci: 'Ctrl+Maj+7' });
    outil('image', 'Image de la médiathèque', () => image(), { actif: () => editor.isActive('imageMediatheque') });
    outil('arrow-counterclockwise', 'Annuler', () => chaine().undo().run(), { possible: () => editor.can().undo(), raccourci: 'Ctrl+Z' });
    outil('arrow-clockwise', 'Rétablir', () => chaine().redo().run(), { possible: () => editor.can().redo(), raccourci: 'Ctrl+Maj+Z' });
    for (const [mot, libelle] of Object.entries(variables)) {
        const b = outil('braces', `Insérer le mot « ${libelle} »`, () => chaine().insertContent({ type: 'text', text: `{${mot}}` }).run());
        b.append(creer('span', { class: 'small ms-1', 'aria-hidden': 'true' }, libelle));
    }
    const arreter = (cible) => outils.forEach(({ b }) => { b.tabIndex = b === cible ? 0 : -1; });
    arreter(outils[0].b);
    barre.addEventListener('focusin', (e) => arreter(e.target.closest('button')));
    barre.addEventListener('keydown', (e) => {
        const i = outils.findIndex(({ b }) => b === document.activeElement);
        const cible = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: outils.length - 1 }[e.key];
        if (i < 0 || undefined === cible) return;
        e.preventDefault();
        outils[(cible + outils.length) % outils.length].b.focus();
    });
    const actualiser = () => {
        for (const { b, actif, possible } of outils) {
            if (actif) {
                b.setAttribute('aria-pressed', actif() ? 'true' : 'false');
                b.classList.toggle('active', actif());
            }
            if (possible) {
                b.setAttribute('aria-disabled', possible() ? 'false' : 'true');
                b.classList.toggle('disabled', !possible());
            }
        }
    };

    async function image() {
        const choisie = editor.isActive('imageMediatheque') ? editor.getAttributes('imageMediatheque') : null;
        const choix = await choisirImage(dialogue, medias, choisie);
        if (editor.isDestroyed) return;
        if (choix) annoncer('');
        const suite = editor.chain().focus();
        if (choix && choisie) suite.updateAttributes('imageMediatheque', choix);
        else if (choix) suite.insertContent({ type: 'imageMediatheque', attrs: choix });
        suite.run();
    }

    editor.on('transaction', actualiser);
    editor.on('update', () => {
        compter();
        clearTimeout(minuteur);
        enAttente.add(ecrire);
        minuteur = setTimeout(ecrire, DELAI);
    });
    editor.on('blur', ecrire);
    label?.addEventListener('click', (e) => { e.preventDefault(); editor.commands.focus(); });

    champ.classList.add('d-none');
    champ.after(cadre);
    compter();
    actualiser();

    return {
        /** Affiche une valeur donnée par le formulaire (retour à la valeur reprise, JSON appliqué, élément déplacé). */
        montrer(texte) {
            if (texte === actuel()) return;
            clearTimeout(minuteur);
            enAttente.delete(ecrire);
            editor.commands.setContent(texte, { emitUpdate: false });
            editor.view.dispatch(closeHistory(editor.state.tr)); // « Annuler » ne mêle pas ce retour à la frappe suivante
            source = texte;
            depart = editor.state.doc;
            compter();
            actualiser();
        },
        modifiable(oui) {
            editor.setEditable(oui, false);
            barre.hidden = !oui;
        },
        /** Erreur affichée par le formulaire sous le champ, ou null. */
        signaler(message) {
            if (message) message.id ||= `${id}-erreur`;
            cadre.classList.toggle('border-danger', null !== message);
            editor.view.dom.setAttribute('aria-invalid', null !== message ? 'true' : 'false');
            editor.view.dom.setAttribute('aria-describedby', [...decrit, message].filter(Boolean).map((e) => e.id).join(' '));
        },
        detruire() {
            clearTimeout(minuteur);
            enAttente.delete(ecrire);
            editor.destroy();
            cadre.remove();
        },
    };
}
