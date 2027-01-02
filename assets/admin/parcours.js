/*
 * Page d'un parcours de l'admin (#819) : ses jeux dans l'ordre, chacun réglé sur place, la durée totale, et ce que voit le visiteur à
 * côté. Mêmes actions du serveur que la page « Programmation » (`/admin/arbre`, #774), avec `page` : elles répondent avec ce parcours à
 * jour (App\Arbre\PageDeParcours), et la page redessine toujours ce que dit le serveur.
 *
 * - Enregistrement immédiat, une action à la fois, avec l'état connu au moment de l'envoi.
 * - Annuler, 8 secondes, la dernière action seulement : l'action inverse part au serveur. Retirer un jeu : rien n'est envoyé avant la
 *   fin du délai, une nouvelle action ou le départ de la page ; d'ici là, le jeu est seulement caché.
 * - Refus : l'ancienne valeur revient, le message est près du champ.
 * - Aperçu : la vraie page du portail dans un cadre (contrôleur portail--apercu), rechargée après chaque changement.
 *
 * SortableJS lui est donné ; testé dans assets/lib/navinum-api/tests/parcours-admin.test.cjs. Textes posés par `textContent`.
 */
import { placer, placerFixe, situer } from '../portail/carte/geo.js';
import { compter, h, insecable, requete } from './musee.js';

const A = '00000000-0000-0000-0000-00000000000a';
/** Appareils de l'aperçu : nom, largeur, hauteur ; aussi pour la page du portail (#820). */
export const FORMATS = { telephone: ['Téléphone', 390, 844], couche: ['Couché', 844, 390], ordinateur: ['Ordinateur', 1440, 900] };
/** En dessous de cette échelle, on montre le milieu de l'écran, lisible, plutôt que tout l'écran en minuscule. */
const ECHELLE_MIN = 0.42;

/** Durée du parcours : { total, sans } en minutes, et le nombre de jeux dont la durée n'est pas indiquée. */
export function dureeTotale(etapes) {
    const connues = etapes.map((e) => e.minutes).filter(Boolean);
    return { total: connues.reduce((a, b) => a + b, 0), sans: etapes.length - connues.length };
}

/** 75 → « 1 h 15 ». */
export const enHeures = (minutes) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;

/** Taille d'un écran de `largeur` × `hauteur` dans la place disponible : jamais agrandi. */
export function echelleApercu(place, [largeur, hauteur]) {
    const echelle = Math.min(place.largeur / largeur, place.hauteur / hauteur, 1);
    return echelle < ECHELLE_MIN && hauteur > largeur ? Math.min(0.62, place.largeur / largeur) : Math.max(echelle, 0);
}

/** `Sortable` : SortableJS, sans lui on ne glisse pas ; `delai` : temps pour annuler, en millisecondes. */
export function monterParcours(racine, { envoyer = requete, Sortable = null, delai = 8000 } = {}) {
    const { adresses, jeton, jetonPlacement, catalogue, page: depart, cartes = { fonds: {}, reperes: {} } } = JSON.parse(racine.dataset.parcours);
    const $ = (nom) => racine.querySelector(`[data-${nom}]`);
    const [zone, voir, bascule, message, fenetre, choixImage] = ['page', 'voir', 'bascule', 'message', 'fenetre', 'choix-image'].map($);
    const etroit = window.matchMedia?.('(max-width: 1099.98px), (max-height: 480px)');
    const voulue = new URLSearchParams(window.location.search).get('exposition');

    let serveur = depart; // dernier état reçu
    let page = depart; // le même, sans le jeu qu'on retire
    let ouvert = null; // jeu réglé
    let renomme = false; // nom du parcours en cours de saisie
    let enSursis = null; // retrait pas encore envoyé : { id, nom, etat }
    let retires = []; // retraits sans réponse du serveur
    let defaire = null;
    let minuteur = 0;
    let file = Promise.resolve();
    let erreur = null; // { cle, texte } : sous le champ refusé
    let tri = null; // SortableJS
    let appuye = false;
    let glisse = false;
    let aRedessiner = false;
    let dessine = false;

    const etape = (id) => page.etapes.find((e) => e.id === id);
    const adresse = (nom, id) => adresses[nom].replace(A, encodeURIComponent(id));
    const exposition = () => page.expositions.find((e) => e.id === voulue) ?? page.expositions[0] ?? null;
    const cite = (texte) => `« ${texte} »`;

    // --- Échanges avec le serveur ---------------------------------------------------------------------------------

    function dire(texte, inverse = null) {
        clearTimeout(minuteur);
        defaire = inverse;
        message.replaceChildren(h('span', {}, insecable(texte)), ...(inverse ? [h('button', { type: 'button', click: annuler }, 'Annuler')] : []));
        minuteur = setTimeout(() => { taire(); solder(); }, inverse ? delai : 4500);
    }

    function taire() {
        clearTimeout(minuteur);
        defaire = null;
        message.replaceChildren();
    }

    function annuler() {
        const action = defaire;
        if (!action) return;
        taire();
        action();
    }

    function recevoir(neuf) {
        serveur = neuf ?? serveur;
        page = { ...serveur, etapes: serveur.etapes.filter((e) => !retires.some((r) => r.id === e.id)) };
        if (!etape(ouvert)) ouvert = null;
    }

    function enFile(travail) {
        const tour = file.then(travail);
        file = tour.catch(() => {});
        return tour;
    }

    const poster = (chemin, donnees) => envoyer(adresses.arbre + chemin, { ...donnees, page: depart.id, _token: jeton });

    /** Le parcours a été supprimé, ou n'est plus à ce compte. */
    function perdu(reponse) {
        if (null !== reponse.page) return false;
        zone.replaceChildren(h('div', { class: 'adm-vide', role: 'alert' }, h('p', {}, 'Ce parcours n’est plus là.'), h('a', { class: 'btn btn-primary', href: adresses.musee }, 'Retour au musée')));
        [voir, bascule].forEach((e) => { e.hidden = true; });
        return true;
    }

    /** Envoie le retrait en attente : il ne s'annule plus. */
    function solder() {
        const r = enSursis;
        if (!r) return;
        enSursis = null;
        taire();
        enFile(async () => {
            const reponse = await poster(`/etape/${r.id}/supprimer`, { etat: r.etat });
            retires = retires.filter((x) => x !== r);
            if (perdu(reponse)) return;
            recevoir(reponse.page ?? (reponse.ok ? { ...serveur, etapes: serveur.etapes.filter((e) => e.id !== r.id) } : null));
            dessiner();
            if (!reponse.ok) { rafraichir(); dire(`${cite(r.nom)} n’est pas retiré. ${reponse.error}`); }
        });
    }

    /**
     * `preparer`, au tour de l'action : [chemin, données], ou null si l'élément n'est plus là. `inverse` : ce que fait « Annuler ».
     * `cle` : le champ d'où elle part, pour un refus.
     */
    function agir(preparer, texte, inverse = null, cle = null) {
        solder();
        taire();
        erreur = null;
        return enFile(async () => {
            const demande = preparer();
            const reponse = demande ? await poster(...demande) : { ok: false, error: 'Pas enregistré : ce jeu n’est plus là.' };
            if (perdu(reponse)) return reponse;
            recevoir(reponse.page);
            if (!reponse.ok && cle) erreur = { cle, texte: reponse.error };
            if (reponse.ok) dire('function' === typeof texte ? texte(reponse) : texte, inverse && (() => inverse(reponse)));
            dessiner();
            if (reponse.ok || reponse.page) rafraichir();
            if (!reponse.ok && !cle) dire(reponse.error);
            return reponse;
        });
    }

    /** Change une valeur ; « Annuler » remet l'ancienne. `valeur(objet)` la lit, `donnees(v)` la met en forme. */
    function changer({ type, id, action, lire, donnees, neuve, dit, cle }) {
        let ancienne;
        const envoi = (valeur, texte, inverse) => agir(() => {
            const objet = 'parcours' === type ? page : etape(id);
            if (!objet) return null;
            ancienne ??= { valeur: lire(objet) };
            return [`/${type}/${id}/${action}`, { ...donnees(valeur), etat: objet.etat }];
        }, texte, inverse, cle);
        return envoi(neuve, dit, () => envoi(ancienne.valeur, 'Annulé', null));
    }

    const nommer = (type, id, neuve, dit, cle) => changer({ type, id, action: 'renommer', neuve, dit, cle, lire: (o) => ('parcours' === type ? o.libelle : o.titre_saisi ?? ''), donnees: (nom) => ({ nom }) });
    const modifier = (type, id, champ, neuve, dit, cle = null) => changer({
        type, id, action: 'modifier', neuve, dit, cle, donnees: (valeur) => ({ champ, valeur }),
        lire: (o) => ('successif' === champ ? (o.successif ? '1' : '0') : String(o[champ] ?? '')),
    });

    /** Range un jeu au rang `position`. */
    function deplacer(id, position, annulable = true) {
        const rang = page.etapes.findIndex((e) => e.id === id);
        if (rang < 0) return;
        if (position === rang || position < 0 || position >= page.etapes.length) {
            dessiner();
            if (position !== rang) dire(position < 0 ? 'Déjà en premier.' : 'Déjà en dernier.');
            return;
        }
        let depuis = rang;
        agir(() => {
            const e = etape(id);
            if (!e) return null;
            depuis = page.etapes.indexOf(e);
            return [`/etape/${id}/deplacer`, { vers: page.id, position: Math.min(position, page.etapes.length - 1), etat: e.etat, place_depart: page.place, place_arrivee: page.place }];
        }, () => `${annulable ? '' : 'Annulé. '}${cite(etape(id)?.titre ?? '')} est le jeu ${page.etapes.findIndex((e) => e.id === id) + 1} sur ${page.etapes.length}`,
        annulable ? () => deplacer(id, depuis, false) : null);
    }

    function ajouter(jeu) {
        agir(() => [`/parcours/${page.id}/etape`, { interactif: jeu.id, place: page.place }], ({ element }) => {
            ouvert = element.id;
            return `${cite(jeu.libelle)} ajouté à la fin`;
        }, async ({ element }) => {
            const { bilan, error } = await envoyer(`${adresses.arbre}/etape/${element.id}/bilan`);
            if (!bilan) dire(error);
            else agir(() => [`/etape/${element.id}/supprimer`, { etat: bilan.etat }], 'Ajout annulé');
        }).then((reponse) => { if (reponse.ok) viser(`ouvre:${reponse.element.id}`); });
    }

    /** Ce que le retrait emporte est lu au serveur ; on ne demande confirmation que s'il emporte plus que le jeu. */
    async function retirer(id) {
        solder();
        await file;
        const { bilan, error } = await envoyer(`${adresses.arbre}/etape/${id}/bilan`);
        if (!bilan) { dire(error); return; }
        const suites = [
            bilan.rendez_vous.length && `${compter(bilan.rendez_vous.length, 'rendez-vous supprimé', 'rendez-vous supprimés')} : ${bilan.rendez_vous.map((r) => cite(r.titre)).join(', ')}.`,
            bilan.ecrans.length + bilan.ecrans_masques && `${compter(bilan.ecrans.length + bilan.ecrans_masques, 'écran du musée ouvrira', 'écrans du musée ouvriront')} la page de l’exposition.`,
        ].filter(Boolean);
        const faire = () => {
            const rang = page.etapes.findIndex((e) => e.id === id);
            const r = { id, nom: bilan.libelle, etat: bilan.etat };
            solder();
            enSursis = r;
            retires.push(r);
            recevoir();
            dessiner();
            dire(`${cite(r.nom)} retiré, avec ses réglages dans ce parcours`, () => {
                enSursis = null;
                retires = retires.filter((x) => x !== r);
                recevoir();
                dessiner();
                viser(`ouvre:${id}`);
                dire(`${cite(r.nom)} est gardé`);
            });
            viser(page.etapes.length ? `ouvre:${page.etapes[Math.min(rang, page.etapes.length - 1)].id}` : 'ajouter');
        };
        if (!suites.length) { faire(); return; }
        ouvrirFenetre(`Retirer ${cite(bilan.libelle)} ?`, suites.map((s) => h('p', {}, insecable(s))), [
            h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => fenetre.close() }, 'Garder'),
            h('button', { type: 'button', class: 'btn btn-danger', click: () => { fenetre.close(); faire(); } }, 'Retirer'),
        ]);
    }

    // --- Fenêtres -------------------------------------------------------------------------------------------------

    function ouvrirFenetre(titre, corps, pied = []) {
        fenetre.replaceChildren(
            h('div', { class: 'adm-fenetre-tete' }, h('h2', { class: 'h5', id: 'adm-fenetre-titre' }, insecable(titre)), h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Fermer', click: () => fenetre.close() })),
            h('div', { class: 'adm-fenetre-corps' }, corps), pied.length ? h('div', { class: 'adm-fenetre-pied' }, pied) : '');
        if (!fenetre.open) fenetre.showModal();
    }
    fenetre.addEventListener('click', (e) => { if (e.target === fenetre) fenetre.close(); });

    const vignette = (source, classe) => source ? h('img', { class: classe, src: source, alt: '', loading: 'lazy', error: (e) => e.target.replaceWith(h('span', { class: classe })) }) : h('span', { class: classe });

    function choisirUnJeu() {
        ouvrirFenetre('Ajouter un jeu', catalogue.length ? h('div', { class: 'adm-choix-jeu' }, catalogue.map((jeu) => h('button', { type: 'button', click: () => { fenetre.close(); ajouter(jeu); } },
            vignette(jeu.image, 'adm-choix-image'), h('span', {}, h('strong', {}, jeu.libelle), jeu.texte && h('small', {}, jeu.texte))))) : h('p', {}, 'Le catalogue est vide.'));
    }

    function montrerQr(e) {
        const qr = `${adresse('qr', e.id)}?exposition=${exposition().id}`;
        ouvrirFenetre('QR code', [
            h('figure', { class: 'adm-qr' }, h('img', { src: qr, alt: `QR code de ${cite(e.titre)}` }), h('figcaption', {}, h('strong', {}, e.titre), ` ${page.libelle}`)),
            h('p', { class: 'form-text' }, 'Il ouvre ce jeu dans le portail. Déjà imprimé, il marche encore si le jeu change de place ou de nom.'),
        ], [
            h('a', { class: 'btn btn-outline-secondary', href: `${qr}&telecharger=1` }, 'Télécharger (SVG)'),
            h('a', { class: 'btn btn-outline-secondary', href: `${qr}&telecharger=1&format=png` }, 'Télécharger (PNG)'),
        ]);
    }

    function changerAdresse() {
        const champ = h('input', { class: 'form-control', id: 'adm-slug', value: page.slug, maxlength: 80, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'adm-slug-aide' });
        const refus = h('p', { class: 'adm-erreur', role: 'alert' });
        const envoi = async (e) => {
            e.preventDefault();
            const neuve = champ.value.trim();
            if (neuve === page.slug) { fenetre.close(); return; }
            refus.textContent = '';
            const reponse = await modifier('parcours', page.id, 'slug', neuve, 'Adresse enregistrée', 'slug');
            erreur = null;
            if (reponse.ok) fenetre.close(); else refus.textContent = reponse.error;
        };
        ouvrirFenetre('Adresse du parcours', h('form', { id: 'adm-slug-form', novalidate: true, submit: envoi },
            h('label', { class: 'form-label', for: 'adm-slug' }, 'Fin de l’adresse'), champ, refus,
            h('p', { class: 'form-text', id: 'adm-slug-aide' }, 'L’ancienne adresse et les QR codes imprimés continuent de marcher.')),
        [h('button', { type: 'submit', class: 'btn btn-primary', form: 'adm-slug-form' }, 'Enregistrer')]);
        champ.focus();
    }

    let imagePour = null; // jeu dont on choisit l'image
    function choisirImage(id) {
        imagePour = id;
        choixImage.querySelector('input').value = '';
        choixImage.querySelector('[data-choisir]').click(); // sélecteur de la médiathèque
    }
    choixImage.querySelector('input').addEventListener('change', (e) => {
        if (imagePour && e.target.value) modifier('etape', imagePour, 'image', e.target.value, 'Image enregistrée', `image:${imagePour}`);
        imagePour = null;
    });

    // --- Dessin ---------------------------------------------------------------------------------------------------

    const viser = (cle) => [...zone.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === cle)?.focus();
    const bouton = (texte, click, plus = {}) => h('button', { type: 'button', class: 'btn btn-outline-secondary', click, ...plus }, texte);
    const lien = (texte, href, plus = {}) => h('a', { class: 'btn btn-outline-secondary', href, ...plus }, texte);
    const sousLeChamp = (cle) => h('p', { class: 'adm-erreur', role: 'alert', id: `erreur-${cle}` }, erreur?.cle === cle ? erreur.texte : '');

    /** Champ enregistré dès qu'on le quitte ou à Entrée ; Échap remet la valeur. */
    function champ(cle, libelle, valeur, attributs, enregistrer, aide, apres = null) {
        const saisie = h('input', {
            class: 'form-control', id: `adm-${cle}`, 'data-cle': cle, value: valeur, autocomplete: 'off', 'aria-describedby': `erreur-${cle} aide-${cle}`, 'aria-invalid': erreur?.cle === cle ? 'true' : null, ...attributs,
            change: () => { if (!dessine && saisie.value.trim() !== valeur) enregistrer(saisie.validity?.badInput ? '?' : saisie.value.trim()); },
            keydown: (e) => {
                if ('Enter' === e.key) { e.preventDefault(); saisie.blur(); saisie.focus(); }
                if ('Escape' === e.key && saisie.value !== valeur) { e.stopPropagation(); saisie.value = valeur; }
            },
        });
        return h('div', { class: 'adm-champ' }, h('label', { class: 'form-label', for: `adm-${cle}` }, libelle), apres ? h('div', { class: 'adm-minutes' }, saisie, apres) : saisie, sousLeChamp(cle),
            h('p', { class: 'form-text', id: `aide-${cle}` }, aide));
    }

    function detail(e, rang) {
        const texteDeFiche = e.minutes && e.duree !== `Environ ${e.minutes} min`;
        return h('div', { class: 'adm-reglages' },
            champ(`titre:${e.id}`, 'Titre dans le portail', e.titre_saisi ?? '', { type: 'text', maxlength: 255, placeholder: e.titre }, (v) => nommer('etape', e.id, v, 'Titre enregistré', `titre:${e.id}`),
                `Jeu du catalogue : ${e.interactif.libelle}. Vide : le titre du jeu.`),
            champ(`minutes:${e.id}`, 'Durée', String(e.minutes ?? ''), { type: 'number', min: 1, max: 240, step: 1, inputmode: 'numeric' }, (v) => modifier('etape', e.id, 'minutes', v, v ? 'Durée enregistrée' : 'Durée effacée', `minutes:${e.id}`),
                texteDeFiche ? `Comptée dans la durée du parcours. Le visiteur lit « ${e.duree} », écrit dans les textes avant de jouer.`
                    : !e.minutes && e.duree ? `Le visiteur lit « ${e.duree} », écrit dans les textes avant de jouer. En minutes, elle compte dans la durée du parcours.` : 'Montrée avant de jouer, et comptée dans la durée du parcours.', 'minutes environ'),
            h('div', { class: 'adm-champ' }, h('span', { class: 'form-label d-block' }, 'Image'),
                h('div', { class: 'adm-image' }, vignette(e.image ?? e.image_du_jeu, 'adm-image-montree'), h('div', {}, h('p', {}, e.image ? 'Choisie pour ce parcours' : e.image_du_jeu ? 'Celle du jeu' : 'Aucune'),
                    bouton('Choisir…', () => choisirImage(e.id), { 'data-cle': `image:${e.id}` }),
                    e.image && h('button', { type: 'button', class: 'btn btn-link', click: () => modifier('etape', e.id, 'image', '', 'Image du jeu reprise', `image:${e.id}`).then(() => viser(`image:${e.id}`)) }, 'Reprendre celle du jeu'))),
                sousLeChamp(`image:${e.id}`)),
            e.sans_borne.length > 0 && h('p', { class: 'alert alert-warning' }, `Ce jeu n’est pas prévu pour un appareil partagé, comme dans ${e.sans_borne.map(cite).join(', ')}.`),
            h('div', { class: 'adm-liens' },
                lien('Régler le jeu', adresse('reglages', e.id), { class: 'btn btn-primary' }), lien('Textes avant de jouer', adresse('textes', e.id)), lien('Scène', adresse('scene', e.id)),
                e.lancable && h('form', { method: 'post', action: adresse('essayer', e.id), target: '_blank' }, h('input', { type: 'hidden', name: '_token', value: jetonPlacement }), h('button', { class: 'btn btn-outline-secondary', type: 'submit' }, 'Essayer')),
                exposition() && bouton('QR code', () => montrerQr(e))),
            h('div', { class: 'adm-liens' },
                bouton('Avancer', () => deplacer(e.id, rang - 1), { disabled: 0 === rang, 'data-cle': `avancer:${e.id}` }), bouton('Reculer', () => deplacer(e.id, rang + 1), { disabled: rang === page.etapes.length - 1, 'data-cle': `reculer:${e.id}` }),
                h('button', { type: 'button', class: 'btn btn-outline-danger', click: () => retirer(e.id) }, 'Retirer du parcours')));
    }

    function rangee(e, rang) {
        const choisi = ouvert === e.id;
        const infos = [e.titre !== e.interactif.libelle && e.interactif.libelle, e.minutes ? enHeures(e.minutes) : e.duree ?? 'durée à indiquer', e.joueurs].filter(Boolean).join(' · ');
        return [
            page.successif && rang > 0 && h('li', { class: 'adm-attend' }, `s’ouvre quand ${cite(page.etapes[rang - 1].titre)} est fini`),
            h('li', { class: `adm-etape${choisi ? ' adm-choisi' : ''}`, 'data-id': e.id },
                h('button', {
                    type: 'button', class: 'adm-icone adm-poignee', 'data-cle': `poignee:${e.id}`, 'aria-label': `Déplacer ${cite(e.titre)}`, title: 'Glisser, ou flèches du clavier', 'aria-keyshortcuts': 'ArrowUp ArrowDown',
                    keydown: (x) => {
                        const pas = { ArrowUp: -1, ArrowDown: 1 }[x.key];
                        if (!pas || x.altKey || x.ctrlKey || x.metaKey) return;
                        x.preventDefault();
                        deplacer(e.id, page.etapes.findIndex((y) => y.id === e.id) + pas);
                    },
                }, h('i', { class: 'bi bi-grip-vertical', 'aria-hidden': 'true' })),
                h('span', { class: 'adm-rang' }, String(rang + 1)),
                vignette(e.image ?? e.image_du_jeu, 'adm-etape-image'),
                h('button', { type: 'button', class: 'adm-ouvre', 'data-cle': `ouvre:${e.id}`, 'aria-expanded': choisi ? 'true' : 'false', click: () => choisir(choisi ? null : e.id) }, h('strong', {}, e.titre), h('small', {}, infos)),
                choisi && detail(e, rang)),
        ];
    }

    function tete() {
        const e = exposition();
        const visible = e?.dans_le_portail && page.etapes.length > 0;
        const etats = [
            !page.etapes.length ? ['Pas encore dans le portail : ajoute un jeu', 'adm-attente'] : visible ? ['Dans le portail', 'adm-bon']
                : [!e ? 'Dans aucune exposition : les visiteurs ne le voient pas' : e.terminee ? 'Exposition terminée' : 'Exposition en préparation : cachée aux visiteurs', 'adm-attente'],
            e && [e.sur_place ? 'Sur les écrans du musée' : 'Chacun sur son appareil'],
            page.partage && ['Dans plusieurs expositions : un changement vaut pour toutes'],
        ].filter(Boolean);
        const saisie = renomme && h('input', {
            class: 'form-control', 'data-cle': 'nom', 'aria-label': 'Nom du parcours', maxlength: 255, value: page.libelle, autocomplete: 'off',
            blur: () => finir(true), keydown: (x) => { if (['Enter', 'Escape'].includes(x.key)) { x.preventDefault(); finir('Enter' === x.key, true); } },
        });
        const finir = (garder, clavier = false) => {
            if (!renomme || dessine) return;
            const nom = saisie.value.trim();
            renomme = false;
            if (garder && nom && nom !== page.libelle) nommer('parcours', page.id, nom, 'Nom enregistré', 'nom').then(() => { if (clavier) viser('renommer'); });
            else { dessiner(); if (clavier) viser('renommer'); }
        };
        return h('header', { class: 'adm-parcours-tete' },
            h('nav', { 'aria-label': 'Fil d’Ariane' }, h('ol', { class: 'breadcrumb' }, h('li', { class: 'breadcrumb-item' }, h('a', { href: adresses.musee }, 'Programmation')),
                e && h('li', { class: 'breadcrumb-item' }, h('a', { href: `${adresses.musee}#${e.id}` }, e.libelle)), h('li', { class: 'breadcrumb-item active', 'aria-current': 'page' }, 'Parcours'))),
            h('div', { class: 'adm-titre' }, saisie || h('h1', { class: 'h3' }, page.libelle, ' ', h('button', { type: 'button', class: 'btn btn-link', 'data-cle': 'renommer', click: () => { renomme = true; erreur = null; dessiner(); viser('nom'); zone.querySelector('[data-cle="nom"]').select(); } }, 'Renommer')),
                page.etapes.length > 0 && e && lien('QR codes', `${adresses.planche}?exposition=${e.id}`, { target: '_blank' }),
                visible && lien('Voir en ligne', `${adresse('portail', e.slug)}/${encodeURIComponent(page.slug)}`, { target: '_blank' })),
            sousLeChamp('nom'),
            h('p', { class: 'adm-etats' }, etats.map(([texte, classe]) => h('span', { class: classe ?? null }, texte))));
    }

    function jeux() {
        if (!page.etapes.length) {
            return h('section', {}, h('h2', { class: 'h5' }, 'Les jeux, dans l’ordre'), h('div', { class: 'adm-parcours-vide' }, h('p', {}, 'Aucun jeu pour l’instant. Le parcours apparaîtra dans le portail avec le premier.'),
                h('button', { type: 'button', class: 'btn btn-primary', 'data-cle': 'ajouter', click: choisirUnJeu }, 'Choisir un jeu')));
        }
        const { total, sans } = dureeTotale(page.etapes);
        return h('section', {}, h('h2', { class: 'h5' }, 'Les jeux, dans l’ordre'), h('ol', { class: 'adm-etapes' }, page.etapes.flatMap(rangee)),
            h('button', { type: 'button', class: 'adm-plus', 'data-cle': 'ajouter', click: choisirUnJeu }, 'Ajouter un jeu'),
            h('p', { class: 'adm-total' }, total ? `En tout, environ ${enHeures(total)}` : 'Durée totale inconnue',
                total > 0 && sans > 0 && h('small', {}, `sans compter ${compter(sans, 'jeu dont la durée n’est pas indiquée en minutes', 'jeux dont la durée n’est pas indiquée en minutes')}`)));
    }

    function ordre() {
        const choix = (valeur, nom, aide) => h('label', { class: 'adm-regle' }, h('input', {
            type: 'radio', class: 'form-check-input', name: 'successif', value: valeur, 'data-cle': `ordre:${valeur}`, checked: page.successif === ('1' === valeur),
            change: () => modifier('parcours', page.id, 'successif', valeur, '1' === valeur ? 'Les jeux s’ouvrent l’un après l’autre' : 'Tous les jeux sont ouverts', 'ordre'),
        }), h('span', {}, h('strong', {}, nom), h('small', {}, aide)));
        return h('section', { hidden: page.etapes.length < 2 && !page.successif }, h('h2', { class: 'h5', id: 'adm-ordre' }, 'Dans quel ordre joue-t-on ?'),
            h('div', { role: 'radiogroup', 'aria-labelledby': 'adm-ordre' }, choix('0', 'Libre', 'Tous les jeux sont ouverts.'),
                choix('1', 'Un jeu après l’autre', 'Un jeu s’ouvre quand le précédent est fini. Un QR code du milieu montre le jeu, et dit lequel finir d’abord.')), sousLeChamp('ordre'));
    }

    /** Place du parcours sur la carte (#875), quand une de ses expositions est montrée en carte. */
    function surLaCarte() {
        const e = [exposition(), ...page.expositions].find((x) => cartes.fonds[x?.fond]);
        if (!e) return null;
        const { carte, image } = cartes.fonds[e.fond];
        const [latitude, longitude] = page.position ? page.position.split(', ').map(Number) : [];
        const point = e.place && placerFixe(placer(latitude, longitude, carte), carte);
        const placerIci = (position) => modifier('parcours', page.id, 'position', position, position ? 'Place enregistrée' : 'Retiré de la carte', 'position');
        const plan = h('div', {
            class: 'adm-plan-carte',
            click: ({ clientX, clientY, currentTarget }) => {
                const r = currentTarget.getBoundingClientRect();
                const ici = situer({ x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height }, carte);
                placerIci(`${ici.latitude.toFixed(4)}, ${ici.longitude.toFixed(4)}`);
            },
        }, h('img', { src: image, alt: '', draggable: 'false' }), point && h('span', { class: 'adm-plan-point', style: `left:${(point.x * 100).toFixed(2)}%;top:${(point.y * 100).toFixed(2)}%` }));
        const repere = h('select', { class: 'form-select', id: 'adm-repere', 'data-cle': 'repere', change: (x) => modifier('parcours', page.id, 'repere', x.target.value, 'Repère enregistré', 'repere') },
            h('option', { value: '' }, 'Des maisons'), Object.entries(cartes.reperes).map(([cle, nom]) => h('option', { value: cle, selected: cle === page.repere }, nom)));
        return h('section', {}, h('h2', { class: 'h5' }, 'Sur la carte'),
            !e.place && h('p', { class: 'alert alert-warning' }, page.position ? 'Cette position est hors de la carte : les visiteurs ne trouvent ce lieu que dans la liste.' : 'Pas encore placé : les visiteurs ne trouvent ce lieu que dans la liste. Touchez la carte pour le poser.'),
            plan,
            champ('position', 'Position', page.position ?? '', { type: 'text', placeholder: '48.8566, 2.3522' }, placerIci, 'Touchez la carte, ou collez ici la latitude et la longitude. Vide : pas sur la carte.'),
            champ('phrase', 'Phrase sous le nom', page.phrase ?? '', { type: 'text', maxlength: 120 }, (v) => modifier('parcours', page.id, 'phrase', v, 'Phrase enregistrée', 'phrase'), 'Une phrase courte pour donner envie.'),
            h('div', { class: 'adm-champ' }, h('label', { class: 'form-label', for: 'adm-repere' }, 'Repère'), repere, sousLeChamp('repere')));
    }

    function reste() {
        const e = exposition();
        return h('section', {}, h('h2', { class: 'h5' }, 'Le parcours'), h('dl', { class: 'adm-paires' },
            h('dt', {}, page.expositions.length > 1 ? 'Expositions' : 'Exposition'),
            h('dd', {}, page.expositions.map((x) => x.libelle).join(', ') || 'Aucune', page.expositions_masquees > 0 && `, et ${compter(page.expositions_masquees, 'exposition d’un autre organisateur', 'expositions d’un autre organisateur')}`,
                '. ', h('a', { href: `${adresses.musee}#${e?.id ?? '-'}/${page.id}` }, 'Changer dans Programmation')),
            h('dt', {}, 'Adresse'), h('dd', {}, `${e ? adresse('portail', e.slug) : '…'}/${page.slug} `, h('button', { type: 'button', class: 'btn btn-link', 'data-cle': 'adresse', click: changerAdresse }, 'Changer'))),
        h('a', { href: adresses.fiche }, 'Tous les réglages du parcours'));
    }

    function dessiner() {
        // Un clic commencé pendant l'enregistrement doit retrouver son bouton
        if (appuye || glisse) { aRedessiner = true; return; }
        aRedessiner = false;
        const actif = zone.contains(document.activeElement) ? document.activeElement : null;
        const cle = actif?.dataset.cle;
        // Une saisie commencée pendant l'enregistrement d'un autre champ reste
        const saisi = 'INPUT' === actif?.tagName && 'radio' !== actif.type && actif.value !== actif.defaultValue && erreur?.cle !== cle ? actif.value : null;
        dessine = true;
        zone.replaceChildren(...[tete(), jeux(), ordre(), surLaCarte(), reste()].filter(Boolean));
        dessine = false;
        if (cle) {
            const suivant = [...zone.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === cle);
            // Rangé en premier ou en dernier : le bouton est désactivé, le clavier reste sur le jeu
            if (suivant?.disabled) viser(`ouvre:${cle.split(':')[1]}`);
            else suivant?.focus({ preventScroll: true });
            if (null !== saisi && suivant) suivant.value = saisi;
        }
        brancherGlisser();
        marquerVues();
    }

    function choisir(id, montrer = false) {
        ouvert = id;
        dessiner();
        if (montrer && id) zone.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'start' });
        if ('jeu' === vue) rafraichir();
        else if (id) cadre.contentWindow?.postMessage({ type: 'navinum:apercu-montrer', etape: id }, window.location.origin);
    }

    function brancherGlisser() {
        tri?.destroy();
        const liste = zone.querySelector('.adm-etapes');
        tri = Sortable && liste ? Sortable.create(liste, {
            handle: '.adm-poignee', draggable: '.adm-etape', animation: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 120,
            forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6,
            ghostClass: 'adm-fantome', fallbackClass: 'adm-volant',
            onStart: () => { glisse = true; },
            onEnd: ({ item }) => {
                glisse = false;
                deplacer(item.dataset.id, [...liste.querySelectorAll('.adm-etape')].indexOf(item)); // redessine toujours
            },
        }) : null;
    }

    // --- Ce que voit le visiteur ----------------------------------------------------------------------------------

    let vue = 'chemin'; // ou 'jeu' : avant de jouer
    let format = window.matchMedia?.('(max-height: 480px)').matches ? 'couche' : 'telephone';
    let version = 0;
    let montree = null; // adresse déjà dans le cadre
    const cadre = h('iframe', { title: 'Aperçu du portail' });
    const appareil = h('div', { class: 'adm-appareil' }, cadre);
    const scene = h('div', { class: 'adm-voir-scene' }, appareil);
    const absent = h('p', { class: 'adm-voir-absent' });
    const segment = (nom, choix, click) => h('div', { class: 'btn-group', role: 'group', 'aria-label': nom }, Object.entries(choix).map(([id, texte]) => h('button', { type: 'button', class: 'btn btn-outline-secondary', 'data-choix': id, click: () => click(id) }, texte)));
    const barre = h('div', { class: 'adm-voir-barre' },
        segment('Moment montré', { chemin: 'Sur le chemin', jeu: 'Avant de jouer' }, (v) => { vue = v; marquerVues(); rafraichir(); }),
        segment('Appareil montré', Object.fromEntries(Object.entries(FORMATS).map(([id, [nom]]) => [id, nom])), (f) => { format = f; marquerVues(); tailler(); }));

    function marquerVues() {
        barre.querySelectorAll('[data-choix]').forEach((b) => {
            const choisi = [vue, format].includes(b.dataset.choix);
            b.classList.toggle('active', choisi);
            b.setAttribute('aria-pressed', choisi ? 'true' : 'false');
            if ('jeu' === b.dataset.choix) b.disabled = !page.etapes.length;
            if ('chemin' === b.dataset.choix) b.textContent = cartes.fonds[exposition()?.fond] ? 'Sur la carte' : 'Sur le chemin';
        });
    }

    function tailler() {
        const [, largeur, hauteur] = FORMATS[format];
        const e = echelleApercu({ largeur: scene.clientWidth - 24, hauteur: scene.clientHeight - 24 }, [largeur, hauteur]);
        if (e <= 0) return;
        Object.assign(appareil.style, { width: `${largeur * e}px`, height: `${hauteur * e}px` });
        Object.assign(cadre.style, { width: `${largeur}px`, height: `${hauteur}px`, transform: `scale(${e})` });
    }

    /** Recharge l'aperçu, s'il est à l'écran : au même endroit, sans pas de plus dans l'historique. */
    function rafraichir(change = true) {
        if (change) version += 1;
        const e = exposition();
        if (!page.etapes.length) vue = 'chemin';
        marquerVues();
        absent.textContent = !page.etapes.length ? 'Ce parcours n’y est pas encore : ajoute un jeu.' : !e ? 'Dans aucune exposition : range-le dans Programmation pour voir la page.' : '';
        absent.hidden = !absent.textContent;
        appareil.hidden = Boolean(absent.textContent);
        if (absent.textContent || voir.hidden || (etroit?.matches && !racine.classList.contains('adm-sur-apercu'))) return;
        const id = ouvert ?? page.etapes[0].id;
        const base = 'jeu' === vue ? adresse('avantDeJouer', id) : adresse('apercu', e.id);
        const neuve = `${base}?v=${version}${'jeu' === vue ? '' : `#jeu-${id}`}`;
        if (neuve === montree) return;
        if (montree && cadre.contentWindow) cadre.contentWindow.location.replace(new URL(neuve, window.location.href).href);
        else cadre.src = neuve;
        montree = neuve;
    }

    window.addEventListener('message', ({ source, origin, data }) => {
        if (source !== cadre.contentWindow || origin !== window.location.origin || 'navinum:apercu-touche' !== data?.type || !data.etape) return;
        if (!etape(data.etape)) { dire('Ce jeu est dans un autre parcours'); return; }
        basculer(false);
        choisir(data.etape, true);
        viser(`ouvre:${data.etape}`);
    });

    function basculer(apercu) {
        racine.classList.toggle('adm-sur-apercu', apercu);
        [...bascule.children].forEach((b, i) => b.setAttribute('aria-pressed', (1 === i) === apercu ? 'true' : 'false'));
        tailler();
        rafraichir(false);
    }
    bascule.replaceChildren(...['Régler', 'Aperçu'].map((texte, i) => h('button', { type: 'button', click: () => basculer(1 === i) }, texte)));

    // --- Départ ---------------------------------------------------------------------------------------------------

    document.addEventListener('keydown', (e) => {
        if ('z' !== e.key || !(e.ctrlKey || e.metaKey) || !defaire || e.target.closest?.('input, textarea')) return;
        e.preventDefault();
        annuler();
    });
    zone.addEventListener('pointerdown', () => { appuye = true; });
    ['pointerup', 'pointercancel'].forEach((nom) => document.addEventListener(nom, () => {
        if (appuye) setTimeout(() => { appuye = false; if (aRedessiner) dessiner(); }, 0); // après le clic
    }));
    window.addEventListener('pagehide', solder);
    // Rendue par le bouton Précédent : ce qui a pu changer entre-temps est relu
    window.addEventListener('pageshow', (e) => { if (e.persisted) window.location.reload(); });

    voir.replaceChildren(barre, scene);
    scene.append(absent);
    [zone, voir, bascule].forEach((e) => { e.hidden = false; });
    racine.classList.add('adm-parcours-pret');
    dessiner();
    basculer(false);
    if (window.ResizeObserver) new window.ResizeObserver(tailler).observe(scene);
    etroit?.addEventListener?.('change', () => { tailler(); rafraichir(false); });
}
