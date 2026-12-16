/*
 * Formulaire de configuration en onglets de l'admin (#410) : configuration d'un interactif et d'une étape de parcours.
 *
 * Un éditeur json-editor par onglet (Général, puis les onglets du jeu), chacun limité à ses champs de premier niveau,
 * et un onglet « Configuration complète ». Chaque onglet a deux vues : le formulaire et le JSON de ses seuls champs
 * (« Vérifier », « Appliquer »). La configuration envoyée au serveur (`#config-json`) est composée à partir des
 * onglets, plus les clés que le schéma ne connaît pas (conservées) ; le serveur valide toujours le tout.
 *
 * Les secrets (`x-navinum.secret`) sont masqués « ••• » dans les vues JSON : un masque laissé tel quel garde la valeur
 * actuelle (le serveur fait de même s'il en reçoit un).
 *
 * Onglet « Éditeur du jeu » (#411) si le manifeste en déclare un : page du jeu dans un iframe (editeur.js), qui lit la
 * configuration composée (secrets masqués, sauf `x-navinum.editeur.secrets`, #412) et propose une configuration complète, reportée dans les onglets.
 */
import { JSONEditor } from '@json-editor/json-editor';
import { brancherEditeur, choisirDansMediatheque } from './editeur.js';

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
 * ouvert, base (valeurs reprises), erreurs ({ id: nombre } du serveur), reprise (« de l'interactif »…) }.
 */
export function configurer(form, donnees) {
    const { onglets, base, reprise } = donnees;
    const cache = form.querySelector('#config-json');
    let initiale;
    try { initiale = JSON.parse(cache.value); } catch { initiale = {}; }
    if (!estObjet(initiale)) initiale = {};
    const tousLesChamps = onglets.flatMap((o) => o.champs);
    // Clés hors schéma : conservées telles quelles, modifiables dans la configuration complète
    let horsSchema = Object.fromEntries(Object.entries(initiale).filter(([k]) => !tousLesChamps.includes(k)));
    const schemaDe = Object.fromEntries(onglets.map((o) => [o.id, o.schema]));
    const titreDe = Object.fromEntries([...onglets.map((o) => [o.id, o.titre]), ['complet', 'Configuration complète']]);
    const ongletDuChamp = (champ) => onglets.find((o) => o.champs.includes(champ))?.id ?? null;
    const editeurs = {};

    const composer = () => {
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
                erreurs.push(autre ? `« ${cle} » appartient à l’onglet ${titreDe[autre]}.` : `« ${cle} » n’est pas un réglage du schéma : saisissez-le dans la configuration complète.`);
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
    const verifierComplet = () => {
        const lu = lire(texteComplet.value, null);
        if (lu.erreurs.length) {
            lister(retourComplet, 'Le JSON n’a pas été appliqué :', lu.erreurs);
            return null;
        }
        const valeur = demasquer(schemaComplet, lu.valeur, composer());
        const erreurs = onglets.flatMap((o) => editeurs[o.id].validate(garder(valeur, o.champs)).map((e) => `${o.titre} · ${libelle(editeurs[o.id], e)}`));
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

    // --- Éditeur du jeu (#411) : chargé à la première ouverture de l'onglet ---
    const iframe = form.querySelector('[data-iframe-editeur]');
    let editeurJeu = null;
    const erreursDe = (valeur) => onglets.flatMap((o) => editeurs[o.id].validate(garder(valeur, o.champs)).map((e) => `${o.titre} · ${libelle(editeurs[o.id], e)}`));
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
    }
    window.addEventListener('beforeunload', (e) => {
        if (!envoi && null !== reference && composer() && JSON.stringify(composer(), null, 2) !== reference) {
            e.preventDefault();
            e.returnValue = '';
        }
    });
    form.addEventListener('submit', (event) => {
        if (event.submitter?.name === 'reset') { envoi = true; return; }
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
