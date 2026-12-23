/*
 * Formulaire de configuration en onglets de l'admin (#410) : configuration d'un interactif et d'une étape de parcours.
 *
 * Un éditeur json-editor par onglet (Général, puis les onglets du jeu), chacun limité à ses champs de premier niveau,
 * et un onglet « Configuration complète ». Chaque onglet a deux vues : le formulaire et le JSON de ses seuls champs
 * (« Vérifier », « Appliquer »). La configuration envoyée au serveur (`#config-json`) est composée à partir des
 * onglets, plus les clés que le schéma ne connaît pas (le serveur les refuse, #567, sauf si le schéma les laisse libres :
 * `donnees.libre`) ; le serveur valide toujours le tout.
 *
 * Les secrets (`x-navinum.secret`) sont masqués « ••• » dans les vues JSON : un masque laissé tel quel garde la valeur
 * actuelle (le serveur fait de même s'il en reçoit un).
 *
 * Onglet « Éditeur du jeu » (#411) si le manifeste en déclare un : page du jeu dans un iframe (editeur.js), qui lit la
 * configuration composée (secrets masqués, sauf `x-navinum.editeur.secrets`, #412) et propose une configuration complète, reportée dans les onglets.
 *
 * Aperçu du jeu à côté des onglets (#580) si le manifeste en déclare un : apercu.js.
 *
 * Textes mis en forme (`navinum-texte`, #580) : éditeur Tiptap (texte.js), chargé seulement si la page en a (`donnees.textes`).
 */
import { JSONEditor } from '@json-editor/json-editor';
import { contientSecret, monterApercu, pourLeJeu } from './apercu.js';
import { brancherEditeur, choisirDansMediatheque } from './editeur.js';
import { brancherTextes, finirSaisies } from './texte.js';

export const MASQUE = '•••';

JSONEditor.defaults.languages.fr = {
    error_notset: 'Ce champ est obligatoire', error_notempty: 'Valeur obligatoire', error_enum: 'Valeur non autorisée',
    error_type: 'Type attendu : {{0}}', error_minLength: 'Au moins {{0}} caractère(s)', error_maxLength: 'Au plus {{0}} caractère(s)',
    error_minimum_incl: 'Doit être ≥ {{0}}', error_maximum_incl: 'Doit être ≤ {{0}}',
    error_minItems: 'Au moins {{0}} élément(s)', error_maxItems: 'Au plus {{0}} élément(s)', error_pattern: 'Format invalide',
    error_additionalItems: 'Trop d’éléments', error_additional_properties: 'Réglage inconnu : {{0}}',
    button_collapse: 'Replier', button_expand: 'Déplier', button_add_row_title: 'Ajouter : {{0}}',
    button_delete_row_title: 'Supprimer : {{0}}', button_delete_row_title_short: 'Supprimer',
    button_move_up_title: 'Monter', button_move_down_title: 'Descendre',
    button_delete_all_title: 'Tout supprimer', button_delete_last_title: 'Supprimer le dernier {{0}}',
    button_copy_row_title_short: 'Dupliquer', button_copy_row_title: 'Dupliquer {{0}}',
    button_save: 'Enregistrer', button_cancel: 'Annuler', button_add: 'Ajouter', button_delete: 'Supprimer',
    delete_confirm: 'Supprimer cet élément ?',
};
JSONEditor.defaults.language = 'fr';

const estObjet = (v) => null !== v && 'object' === typeof v && !Array.isArray(v);

/** Égalité profonde de deux valeurs JSON (ordre des clés indifférent). */
export function egal(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => egal(v, b[i]));
    }
    if (!estObjet(a) || !estObjet(b)) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && egal(a[k], b[k]));
}

const estSecret = (noeud) => true === noeud?.['x-navinum']?.secret;

/** La valeur avec chaque secret remplacé par le masque (propriétés et éléments de liste, comme côté serveur). */
export function masquer(schema, valeur) {
    if (estSecret(schema)) return undefined === valeur ? valeur : MASQUE;
    if (Array.isArray(valeur)) return valeur.map((v) => masquer(schema?.items ?? {}, v));
    if (estObjet(valeur) && estObjet(schema?.properties)) {
        const copie = { ...valeur };
        for (const [nom, sous] of Object.entries(schema.properties)) {
            if (Object.hasOwn(copie, nom)) copie[nom] = masquer(sous, copie[nom]);
        }
        return copie;
    }
    return valeur;
}

/** Remet la valeur réelle à la place de chaque secret laissé masqué (même chemin dans `reelle`). */
export function demasquer(schema, valeur, reelle) {
    if (estSecret(schema)) return MASQUE === valeur ? reelle : valeur;
    if (Array.isArray(valeur)) return valeur.map((v, i) => demasquer(schema?.items ?? {}, v, Array.isArray(reelle) ? reelle[i] : undefined));
    if (estObjet(valeur) && estObjet(schema?.properties)) {
        const copie = { ...valeur };
        for (const [nom, sous] of Object.entries(schema.properties)) {
            if (Object.hasOwn(copie, nom)) copie[nom] = demasquer(sous, copie[nom], estObjet(reelle) ? reelle[nom] : undefined);
        }
        return copie;
    }
    return valeur;
}

/** Les clés de `objet` qui sont dans `champs`. */
const garder = (objet, champs) => Object.fromEntries(Object.entries(objet ?? {}).filter(([k]) => champs.includes(k)));

/**
 * Monte le formulaire en onglets dans `form` (#config-form). `donnees` : { onglets: [{ id, titre, champs, schema }],
 * ouvert, base (valeurs reprises), erreurs ({ id: nombre } du serveur), reprise (« de l'interactif »…), libre (clés hors
 * schéma acceptées), textes ({ medias } si le schéma a un texte mis en forme, sinon null) }.
 */
export function configurer(form, donnees) {
    const { onglets, base, reprise } = donnees;
    const cache = form.querySelector('#config-json');
    let initiale;
    try { initiale = JSON.parse(cache.value); } catch { initiale = {}; }
    if (!estObjet(initiale)) initiale = {};
    const tousLesChamps = onglets.flatMap((o) => o.champs);
    // Clés hors schéma : gardées dans la page, à corriger ou à retirer dans la configuration complète
    let horsSchema = Object.fromEntries(Object.entries(initiale).filter(([k]) => !tousLesChamps.includes(k)));
    const inconnus = (valeur) => (donnees.libre ? [] : Object.keys(valeur).filter((k) => !tousLesChamps.includes(k)).map((k) => `« ${k} » : réglage inconnu.`));
    const schemaDe = Object.fromEntries(onglets.map((o) => [o.id, o.schema]));
    const titreDe = Object.fromEntries([...onglets.map((o) => [o.id, o.titre]), ['complet', 'Configuration complète']]);
    const ongletDuChamp = (champ) => onglets.find((o) => o.champs.includes(champ))?.id ?? null;
    const editeurs = {};
    let apercu = null; // aperçu du jeu (#580), monté quand tous les onglets sont prêts

    if (donnees.textes) brancherTextes(JSONEditor, { medias: donnees.textes.medias, dialogue: document.getElementById('texte-image') });

    const composer = () => {
        finirSaisies(); // dernières frappes des textes mis en forme
        const config = { ...horsSchema };
        for (const o of onglets) Object.assign(config, editeurs[o.id]?.getValue() ?? garder(initiale, o.champs));
        return config;
    };
    const synchroniser = () => { cache.value = JSON.stringify(composer(), null, 2); };

    // --- Onglets ARIA : flèches, Début, Fin ; l'adresse garde l'onglet ouvert (?onglet=) ---
    const liste = form.querySelector('#config-onglets');
    const boutons = [...liste.querySelectorAll('[role="tab"]')];
    const panneau = (id) => form.querySelector(`[data-panneau="${id}"]`);
    const ouvrir = (id, focus = false) => {
        for (const b of boutons) {
            const actif = b.dataset.onglet === id;
            b.classList.toggle('active', actif);
            b.setAttribute('aria-selected', actif ? 'true' : 'false');
            b.tabIndex = actif ? 0 : -1;
            panneau(b.dataset.onglet).hidden = !actif;
            if (actif && focus) b.focus();
        }
        if ('complet' === id) afficherComplet();
        if ('editeur' === id) chargerEditeur();
        apercu?.onglet(id);
        const url = new URL(window.location.href);
        url.searchParams.set('onglet', id);
        window.history.replaceState(null, '', url);
    };
    liste.addEventListener('click', (e) => {
        const b = e.target.closest('[role="tab"]');
        if (b) ouvrir(b.dataset.onglet);
    });
    liste.addEventListener('keydown', (e) => {
        const i = boutons.indexOf(document.activeElement);
        if (i < 0) return;
        const cible = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: boutons.length - 1 }[e.key];
        if (undefined === cible) return;
        e.preventDefault();
        ouvrir(boutons[(cible + boutons.length) % boutons.length].dataset.onglet, true);
    });

    const compter = (id, n) => {
        const badge = form.querySelector(`#onglet-${id} [data-compteur]`);
        badge.firstChild.textContent = String(n);
        badge.classList.toggle('d-none', 0 === n);
    };

    // Erreur de json-editor nommée par les titres du chemin, comme côté serveur (#225)
    const libelle = (editor, erreur) => {
        const segments = erreur.path.split('.').slice(1);
        const titres = [];
        let chemin = 'root';
        for (const segment of segments) {
            const parent = chemin;
            chemin += `.${segment}`;
            if (/^\d+$/.test(segment)) {
                const liste = titres.pop() ?? 'Élément';
                const titreItem = editor.getEditor(parent)?.schema?.items?.title;
                titres.push(titreItem ? `${titreItem} ${Number(segment) + 1}` : `${liste} n° ${Number(segment) + 1}`);
            } else {
                titres.push(editor.getEditor(chemin)?.schema?.title || segment);
            }
        }
        const champ = titres.pop();
        const ou = titres.length ? ` (${titres.join(' › ')})` : '';
        return `${champ ? `« ${champ} »` : 'La configuration'}${ou} : ${erreur.message}`;
    };
    /** Vide une boîte de messages et lui rend ses classes d'origine. */
    const vider = (boite) => {
        boite.dataset.classes ??= boite.className;
        boite.replaceChildren();
        boite.className = boite.dataset.classes;
    };
    const lister = (boite, titre, lignes, classe = 'alert alert-danger') => {
        vider(boite);
        boite.className = `${classe} ${boite.dataset.classes.replace(/\b(d-none|alert(-\w+)?)\b/g, '')}`.trim();
        const p = document.createElement('p');
        p.className = lignes.length ? 'fw-semibold mb-1' : 'mb-0';
        p.textContent = titre;
        boite.append(p);
        if (lignes.length) {
            const ul = document.createElement('ul');
            ul.className = 'mb-0';
            for (const ligne of lignes) {
                const li = document.createElement('li');
                li.textContent = ligne;
                ul.append(li);
            }
            boite.append(ul);
        }
        boite.hidden = false;
    };

    /** Lit le JSON d'une vue : objet attendu, clés de l'onglet seulement (`champs`, null : toutes). */
    const lire = (texte, champs) => {
        let valeur;
        try { valeur = JSON.parse(texte); } catch (e) { return { erreurs: [`JSON invalide : ${e.message}`] }; }
        if (!estObjet(valeur)) return { erreurs: ['Un objet JSON est attendu : { … }.'] };
        const erreurs = [];
        if (null !== champs) {
            for (const cle of Object.keys(valeur).filter((k) => !champs.includes(k))) {
                const autre = ongletDuChamp(cle);
                erreurs.push(autre ? `« ${cle} » appartient à l’onglet ${titreDe[autre]}.` : `« ${cle} » n’est pas un réglage du jeu${donnees.libre ? ' : saisissez-le dans la configuration complète' : ''}.`);
            }
        }
        return { valeur, erreurs };
    };

    // --- Un éditeur par onglet ---
    let prets = 0;
    for (const o of onglets) {
        const section = panneau(o.id);
        const editor = new JSONEditor(section.querySelector('[data-editeur]'), {
            // Racine sans titre ni bouton « Replier » : l'onglet la nomme déjà
            schema: { ...o.schema, options: { ...(o.schema.options ?? {}), compact: true, disable_collapse: true } },
            startval: garder(initiale, o.champs),
            theme: 'bootstrap5',
            disable_properties: true,
            disable_edit_json: true,
            prompt_before_delete: true,
            show_errors: 'interaction',
            array_controls_top: false,
        });
        editeurs[o.id] = editor;
        const marques = {};
        const resume = section.querySelector('[data-resume]');

        // Valeur reprise ou modifiée ici, pour chaque champ, avec retour à la valeur reprise (#410)
        const marquer = () => {
            const valeur = editor.getValue() ?? {};
            let modifies = 0;
            for (const champ of o.champs) {
                const marque = marques[champ];
                if (!marque) continue;
                const repris = Object.hasOwn(base, champ) ? egal(valeur[champ], base[champ]) : undefined === valeur[champ];
                modifies += repris ? 0 : 1;
                marque.etat.className = `badge ${repris ? 'text-bg-light border' : 'text-bg-warning'}`;
                marque.etat.textContent = repris ? `Repris ${reprise}` : 'Modifié ici';
                marque.bouton.hidden = repris || !Object.hasOwn(base, champ);
                marque.boite.closest('[data-schemapath]')?.classList.toggle('nv-modifie', !repris);
            }
            resume.textContent = modifies ? `${modifies} réglage(s) modifié(s) ici` : `Tous les réglages sont repris ${reprise}`;
        };
        editor.on('ready', () => {
            for (const champ of o.champs) {
                const sous = editor.getEditor(`root.${champ}`);
                if (!sous?.container) continue;
                const boite = document.createElement('div');
                boite.className = 'd-flex flex-wrap align-items-center gap-2 small mb-1';
                const etat = document.createElement('span');
                const bouton = document.createElement('button');
                bouton.type = 'button';
                bouton.className = 'btn btn-link btn-sm p-0';
                bouton.textContent = `Revenir à la valeur ${reprise}`;
                bouton.setAttribute('aria-label', `${sous.schema?.title ?? champ} : revenir à la valeur ${reprise}`);
                bouton.addEventListener('click', () => sous.setValue(structuredClone(base[champ])));
                boite.append(etat, bouton);
                sous.container.prepend(boite);
                marques[champ] = { boite, etat, bouton };
            }
            marquer();
            prets += 1;
            if (prets === onglets.length) demarrer();
        });
        editor.on('change', () => {
            if (prets === onglets.length) synchroniser();
            marquer();
            apercu?.actualiser();
        });
        section.querySelector('[data-revenir-onglet]').addEventListener('click', () => {
            const valeur = { ...editor.getValue() };
            for (const champ of o.champs) {
                if (Object.hasOwn(base, champ)) valeur[champ] = structuredClone(base[champ]);
            }
            editor.setValue(valeur);
        });

        // Vue JSON de l'onglet
        const vueFormulaire = section.querySelector('[data-formulaire]');
        const vueJson = section.querySelector('[data-json]');
        const texte = vueJson.querySelector('[data-texte]');
        const retour = vueJson.querySelector('[data-retour]');
        const remplir = () => { texte.value = JSON.stringify(masquer(o.schema, editor.getValue()), null, 2); vider(retour); };
        for (const b of section.querySelectorAll('[data-vue]')) {
            b.addEventListener('click', () => {
                const json = 'json' === b.dataset.vue;
                if (json) remplir();
                vueJson.hidden = !json;
                vueFormulaire.hidden = json;
                for (const autre of section.querySelectorAll('[data-vue]')) {
                    autre.classList.toggle('active', autre === b);
                    autre.setAttribute('aria-pressed', autre === b ? 'true' : 'false');
                }
            });
        }
        const verifier = () => {
            const lu = lire(texte.value, o.champs);
            if (lu.erreurs.length) {
                lister(retour, 'Le JSON n’a pas été appliqué :', lu.erreurs);
                return null;
            }
            const valeur = demasquer(o.schema, lu.valeur, editor.getValue());
            const erreurs = editor.validate(valeur).map((e) => libelle(editor, e));
            return { valeur, erreurs };
        };
        vueJson.querySelector('[data-verifier]').addEventListener('click', () => {
            const v = verifier();
            if (v) lister(retour, v.erreurs.length ? `${v.erreurs.length} réglage(s) à corriger :` : 'JSON valide pour cet onglet.', v.erreurs, v.erreurs.length ? 'alert alert-warning' : 'alert alert-success');
        });
        vueJson.querySelector('[data-appliquer]').addEventListener('click', () => {
            const v = verifier();
            if (!v) return;
            editor.setValue(v.valeur);
            remplir();
            lister(retour, v.erreurs.length ? `Appliqué au formulaire, ${v.erreurs.length} réglage(s) à corriger :` : 'Appliqué au formulaire.', v.erreurs, v.erreurs.length ? 'alert alert-warning' : 'alert alert-success');
        });
    }

    // --- Configuration complète ---
    const complet = panneau('complet');
    const texteComplet = complet.querySelector('[data-texte]');
    const retourComplet = complet.querySelector('[data-retour]');
    const schemaComplet = { properties: Object.assign({}, ...onglets.map((o) => o.schema.properties ?? {})) };
    function afficherComplet() {
        texteComplet.value = JSON.stringify(masquer(schemaComplet, composer()), null, 2);
        vider(retourComplet);
    }
    const erreursDe = (valeur) => [...onglets.flatMap((o) => editeurs[o.id].validate(garder(valeur, o.champs)).map((e) => `${o.titre} · ${libelle(editeurs[o.id], e)}`)),
        ...inconnus(valeur).map((e) => `${titreDe.complet} · ${e}`)];
    const verifierComplet = () => {
        const lu = lire(texteComplet.value, null);
        if (lu.erreurs.length) {
            lister(retourComplet, 'Le JSON n’a pas été appliqué :', lu.erreurs);
            return null;
        }
        const valeur = demasquer(schemaComplet, lu.valeur, composer());
        const erreurs = erreursDe(valeur);
        return { valeur, erreurs };
    };
    complet.querySelector('[data-verifier]').addEventListener('click', () => {
        const v = verifierComplet();
        if (v) lister(retourComplet, v.erreurs.length ? `${v.erreurs.length} réglage(s) à corriger :` : 'Configuration valide.', v.erreurs, v.erreurs.length ? 'alert alert-warning' : 'alert alert-success');
    });
    complet.querySelector('[data-appliquer]').addEventListener('click', () => {
        const v = verifierComplet();
        if (!v) return;
        horsSchema = Object.fromEntries(Object.entries(v.valeur).filter(([k]) => !tousLesChamps.includes(k)));
        for (const o of onglets) editeurs[o.id].setValue(garder(v.valeur, o.champs));
        synchroniser();
        afficherComplet();
        lister(retourComplet, v.erreurs.length ? `Appliqué aux onglets, ${v.erreurs.length} réglage(s) à corriger :` : 'Appliqué aux onglets.', v.erreurs, v.erreurs.length ? 'alert alert-warning' : 'alert alert-success');
    });

    // --- Vignette d'une image livrée avec le jeu (#465) : son chemin (`images/x.jpg`) est relatif au dossier de
    // l'interactif, sur le domaine des interactifs ; une image de la médiathèque a déjà son adresse ---
    if (donnees.images) {
        const corriger = (img) => {
            const src = img.getAttribute('src') ?? '';
            if ('' !== src && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(src)) {
                img.src = new URL(src, donnees.images).href;
                img.closest('a')?.setAttribute('href', img.src);
            }
        };
        form.querySelectorAll('a > img').forEach(corriger);
        new MutationObserver((changements) => {
            for (const c of changements) {
                if ('attributes' === c.type) corriger(c.target);
                else c.addedNodes.forEach((n) => { if (n instanceof Element) (n.matches('a > img') ? [n] : n.querySelectorAll('a > img')).forEach(corriger); });
            }
        }).observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
    }

    // --- Recherche d'un champ ou d'un élément : ouvre son onglet (#465) ---
    rechercher(form, donnees.index ?? [], titreDe, (onglet, chemin) => {
        ouvrir(onglet);
        const section = panneau(onglet);
        if ('complet' === onglet) return section.querySelector('[data-texte]');
        // Vue formulaire, et les listes ou objets repliés qui contiennent le champ dépliés
        section.querySelector('[data-vue="formulaire"]')?.click();
        const editor = editeurs[onglet];
        const segments = chemin.split('.');
        for (let i = 2; i <= segments.length; i += 1) {
            const parent = editor?.getEditor(segments.slice(0, i).join('.'));
            if (parent?.collapsed) (parent.toggle_button ?? parent.collapse_control)?.click(); // objet ou liste
        }
        return section.querySelector(`[data-schemapath="${CSS.escape(chemin)}"]`);
    });

    // --- Éditeur du jeu (#411) : chargé à la première ouverture de l'onglet ---
    const iframe = form.querySelector('[data-iframe-editeur]');
    let editeurJeu = null;
    if (iframe && donnees.editeur) {
        const boite = form.querySelector('[data-erreurs-editeur]');
        const montrer = (erreurs) => {
            if (erreurs.length) {
                lister(boite, `${erreurs.length} réglage(s) à corriger :`, erreurs, 'alert alert-warning');
            } else {
                vider(boite);
                boite.classList.add('d-none');
            }
        };
        editeurJeu = brancherEditeur({
            iframe,
            origine: donnees.editeur.origine,
            lire: () => ({
                // Secrets masqués, sauf si le jeu demande à les voir (x-navinum.editeur.secrets, #412)
                config: true === donnees.editeur.secrets ? composer() : masquer(schemaComplet, composer()),
                schema: donnees.editeur.schema,
                medias: Object.fromEntries(donnees.editeur.medias.map((m) => [m.valeur, m.adresse])),
                erreurs: donnees.editeur.erreurs,
            }),
            proposer: (config) => {
                const valeur = demasquer(schemaComplet, config, composer());
                horsSchema = Object.fromEntries(Object.entries(valeur).filter(([k]) => !tousLesChamps.includes(k)));
                for (const o of onglets) editeurs[o.id].setValue(garder(valeur, o.champs));
                synchroniser();
                const erreurs = erreursDe(valeur);
                montrer(erreurs);
                editeurJeu.annoncer(erreurs);
                return { erreurs };
            },
            choisirMedia: (actuel) => choisirDansMediatheque(form.querySelector('[data-mediatheque]'), donnees.editeur.medias, actuel),
        });
    }
    function chargerEditeur() {
        if (iframe && !iframe.getAttribute('src')) iframe.setAttribute('src', iframe.dataset.src);
    }

    // --- Aperçu du jeu (#580) : la configuration composée, et les réglages faits dans l'aperçu ---
    function monterLApercu() {
        const cadre = form.querySelector('[data-apercu]');
        if (!cadre || !donnees.apercu) return;
        const { medias } = donnees.apercu;
        const ouvert = () => boutons.find((b) => 'true' === b.getAttribute('aria-selected')).dataset.onglet;
        const aCorriger = (id, erreurs) => erreurs.map((e) => `${libelle(editeurs[id], e)}.`);
        apercu = monterApercu({
            form,
            panneau: cadre,
            donnees: donnees.apercu,
            lire: () => ({
                config: pourLeJeu(schemaComplet, composer(), { adresses: medias.valeurs, dossier: donnees.images }),
                medias: medias.textes,
                erreurs: aCorriger(ouvert(), editeurs[ouvert()]?.validate() ?? []), // aucun pour « Configuration complète »
            }),
            changer: (champ, valeur) => {
                const id = ongletDuChamp(champ.split('.')[0]);
                const editor = donnees.apercu.onglets.includes(id) ? editeurs[id] : null;
                const cible = editor?.getEditor(`root.${champ}`);
                if (!cible) throw new Error(`« ${champ} » : réglage inconnu, ou hors des onglets de l’aperçu.`);
                const secret = champ.split('.').some((_, i, segments) => true === editor.getEditor(`root.${segments.slice(0, i + 1).join('.')}`)?.schema?.['x-navinum']?.secret);
                if (secret || contientSecret(cible.schema)) throw new Error(`« ${champ} » : un réglage secret ne se change pas depuis l’aperçu.`);
                cible.setValue(valeur);
                cible.onChange(true); // sinon les niveaux au-dessus ne voient pas une liste raccourcie
                return { erreurs: aCorriger(id, editor.validate(editor.getValue())) };
            },
        });
        apercu.onglet(ouvert());
    }

    // Module chargé, éditeurs construits : pas de secours (#224), même si json-editor n'est pas encore prêt
    liste.dataset.pret = '1';

    // --- Démarrage, enregistrement, modifications non enregistrées ---
    let reference = null;
    let envoi = false;
    function demarrer() {
        synchroniser();
        reference = cache.value;
        const enErreur = boutons.find((b) => Number(donnees.erreurs?.[b.dataset.onglet] ?? 0) > 0);
        if (enErreur) {
            ouvrir(enErreur.dataset.onglet, true); // erreurs du serveur : focus sur le premier onglet en erreur
        } else if ('complet' === donnees.ouvert) {
            afficherComplet();
        } else if ('editeur' === donnees.ouvert) {
            chargerEditeur();
        }
        monterLApercu();
    }
    window.addEventListener('beforeunload', (e) => {
        if (!envoi && null !== reference && composer() && JSON.stringify(composer(), null, 2) !== reference) {
            e.preventDefault();
            e.returnValue = '';
        }
    });
    form.addEventListener('submit', (event) => {
        // Retour aux valeurs reprises, ou fichier importé (#465) : le serveur valide le fichier, pas les onglets
        if (['reset', 'importer'].includes(event.submitter?.name)) { envoi = true; return; }
        synchroniser();
        let premier = null;
        for (const o of onglets) {
            const editor = editeurs[o.id];
            const erreurs = editor.validate(editor.getValue()); // sans argument : résultat mis en cache, recalculé en différé
            compter(o.id, erreurs.length);
            const boite = panneau(o.id).querySelector('[data-erreurs]');
            if (erreurs.length) {
                editor.options.show_errors = 'always';
                editor.onChange();
                lister(boite, 'À corriger dans cet onglet :', erreurs.map((e) => libelle(editor, e)));
                premier ??= o.id;
            } else {
                vider(boite);
                boite.classList.add('d-none');
            }
        }
        if (premier) {
            event.preventDefault();
            ouvrir(premier, true);
        } else {
            envoi = true;
        }
    });
}

/** Texte comparable : minuscules, sans accents ni espaces superflus. */
export const normaliser = (texte) => String(texte).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Entrées de l'index dont le libellé propre ou le texte (titre, nom, aide, valeurs d'un élément) contient tous les
 * mots cherchés, dans l'ordre de l'index (les champs avant leurs éléments, onglet par onglet).
 */
export function trouver(index, terme, max = 8) {
    const mots = normaliser(terme).split(' ').filter(Boolean);
    if (!mots.length) return [];
    return index.filter((e) => {
        const texte = normaliser(`${e.libelle.split(' › ').pop()} ${e.texte}`); // l'entrée elle-même, pas ses parents
        return mots.every((m) => texte.includes(m));
    }).slice(0, max);
}

/**
 * Champ de recherche au-dessus des onglets : la liste des résultats (onglet › libellé) ; un résultat ouvre son
 * onglet, met le champ en évidence et lui donne le focus. `atteindre(onglet, chemin)` rend l'élément à montrer.
 */
function rechercher(form, index, titreDe, atteindre) {
    const boite = form.querySelector('#config-recherche');
    if (!boite || !index.length) return;
    boite.classList.remove('d-none');
    const champ = boite.querySelector('#config-recherche-texte');
    const etat = boite.querySelector('#config-recherche-etat');
    const resultats = boite.querySelector('#config-recherche-resultats');
    const afficher = () => {
        const trouves = trouver(index, champ.value);
        resultats.replaceChildren(...trouves.map((e) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'list-group-item list-group-item-action py-2';
            const onglet = document.createElement('span');
            onglet.className = 'badge text-bg-light border me-2';
            onglet.textContent = titreDe[e.onglet] ?? e.onglet;
            b.append(onglet, document.createTextNode(e.libelle));
            b.addEventListener('click', () => {
                const cible = atteindre(e.onglet, e.chemin);
                champ.value = '';
                afficher();
                if (!cible) return;
                cible.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                form.querySelectorAll('.nv-trouve').forEach((el) => el.classList.remove('nv-trouve'));
                cible.classList.add('nv-trouve');
                // Premier champ de saisie visible (json-editor garde des zones cachées, comme son « Modifier le JSON »)
                const visible = (selecteur) => [cible, ...cible.querySelectorAll(selecteur)].find((el) => el.matches(selecteur) && null !== el.offsetParent);
                (visible('input:not([type="hidden"]), select, textarea, [contenteditable="true"]') ?? visible('button'))?.focus({ preventScroll: true });
            });
            return b;
        }));
        etat.textContent = '' === champ.value.trim() ? '' : (trouves.length ? `${trouves.length} résultat(s)` : 'Aucun réglage ni élément trouvé.');
    };
    champ.addEventListener('input', afficher);
    champ.addEventListener('keydown', (e) => {
        if ('Enter' === e.key) { // pas d'envoi du formulaire : le premier résultat est ouvert
            e.preventDefault();
            resultats.querySelector('button')?.click();
        } else if ('ArrowDown' === e.key) {
            e.preventDefault();
            resultats.querySelector('button')?.focus();
        }
    });
    resultats.addEventListener('keydown', (e) => {
        const boutons = [...resultats.querySelectorAll('button')];
        const i = boutons.indexOf(document.activeElement);
        if ('ArrowDown' === e.key || 'ArrowUp' === e.key) {
            e.preventDefault();
            const j = i + ('ArrowDown' === e.key ? 1 : -1);
            (j < 0 ? champ : boutons[Math.min(j, boutons.length - 1)]).focus();
        }
    });
}
