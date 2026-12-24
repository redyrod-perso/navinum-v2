/*
 * Champs adaptés du formulaire de configuration d'un jeu (#621), sans rien changer à ce qui est enregistré : ni le nom des
 * réglages, ni leur format, ni les contrôles. Le schéma du jeu reste la seule source.
 *
 * - `adapter(schema)` prépare la présentation, avant json-editor : un réglage oui/non devient une case à cocher, une longue
 *   liste s'ouvre repliée, un résumé par élément (sauf si le manifeste règle déjà ce champ : `format`, `options`,
 *   `headerTemplate`, `x-navinum.ui.replie`).
 * - `monterCurseurs(editor)` ajoute un curseur à côté d'un nombre borné. Le champ du nombre reste le champ : le curseur
 *   le règle à la souris ou au doigt, le clavier et les lecteurs d'écran gardent le champ seul.
 */

const estObjet = (v) => null !== v && 'object' === typeof v && !Array.isArray(v);
const PAS_MAX = 300; // au-delà, un curseur ne vise plus juste

/** Premier texte libre d'un élément, pour le résumer ; jamais un secret ni un identifiant technique. */
function resume(proprietes) {
    return Object.entries(proprietes).find(([cle, p]) => 'string' === p?.type && /^[A-Za-z0-9_]+$/.test(cle)
        && !p.enum && !p.pattern && !p.format && !p['x-navinum']?.secret && !['id', 'code', 'slug'].includes(cle))?.[0] ?? null;
}

/** Copie du schéma avec la présentation adaptée ; le schéma reçu n'est pas modifié. */
export function adapter(schema) {
    if (Array.isArray(schema)) return schema.map(adapter);
    if (!estObjet(schema)) return schema;
    const s = Object.fromEntries(Object.entries(schema).map(([cle, valeur]) => {
        if (['properties', 'definitions', '$defs'].includes(cle) && estObjet(valeur)) return [cle, Object.fromEntries(Object.entries(valeur).map(([k, v]) => [k, adapter(v)]))];
        return ['items', 'oneOf', 'anyOf', 'allOf'].includes(cle) ? [cle, adapter(valeur)] : [cle, valeur];
    }));
    if ('boolean' === s.type && !s.format && !s.enum) s.format = 'checkbox';
    const element = s.items;
    if ('array' === s.type && 'object' === element?.type && estObjet(element.properties) && !s.format && !element.format
        && undefined === s['x-navinum']?.ui?.replie && undefined === element.headerTemplate && undefined === element.options?.collapsed
        && (Object.keys(element.properties).length > 2 || Object.values(element.properties).some((p) => ['array', 'object'].includes(p?.type)))) {
        const champ = resume(element.properties);
        const titre = String(element.title ?? 'Élément').replace(/[{}]/g, '');
        element.headerTemplate = champ ? `${titre} {{ i1 }} · {{ self.${champ} }}` : `${titre} {{ i1 }}`;
        element.options = { ...(element.options ?? {}), collapsed: true };
    }
    return s;
}

/** Bornes d'un curseur, ou null si le réglage n'est pas un nombre borné des deux côtés à portée de souris. */
export function bornes(schema) {
    if (!['integer', 'number'].includes(schema?.type) || schema.enum || schema.format) return null;
    const { minimum: min, maximum: max } = schema;
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    const pas = Number.isFinite(schema.multipleOf) && schema.multipleOf > 0 ? schema.multipleOf : ('integer' === schema.type ? 1 : (max - min) / 100);
    return (max - min) / pas > PAS_MAX ? null : { min, max, pas };
}

/** Curseurs des nombres bornés d'un éditeur ; à rappeler après un changement (éléments ajoutés, valeurs changées). */
export function monterCurseurs(editor) {
    for (const sous of Object.values(editor.editors ?? {})) {
        const champ = sous?.input;
        if (!champ || 'INPUT' !== champ.tagName) continue;
        const curseur = champ.parentElement?.querySelector(':scope > input[data-curseur]');
        if (curseur) {
            if (document.activeElement !== curseur) curseur.value = sous.getValue() ?? curseur.min;
            continue;
        }
        const b = bornes(sous.schema);
        if (!b || !champ.parentElement) continue;
        const nouveau = document.createElement('input');
        Object.assign(nouveau, { type: 'range', className: 'form-range', tabIndex: -1, disabled: champ.disabled });
        Object.assign(nouveau.dataset, { curseur: '' });
        nouveau.setAttribute('aria-hidden', 'true'); // le champ dit déjà le nom, la valeur et les bornes
        nouveau.min = b.min;
        nouveau.max = b.max;
        nouveau.step = b.pas;
        nouveau.value = sous.getValue() ?? b.min;
        champ.inputMode = 'integer' === sous.schema.type ? 'numeric' : 'decimal';
        const boite = document.createElement('div');
        boite.className = 'adm-nombre';
        champ.before(boite);
        boite.append(champ, nouveau);
        nouveau.addEventListener('input', () => {
            sous.setValue(Number(nouveau.value));
            sous.onChange(true);
        });
    }
}
