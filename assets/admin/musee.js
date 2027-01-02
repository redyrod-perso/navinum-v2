/*
 * Page « Programmation » de l'admin (#776) : expositions, parcours et jeux dans un seul arbre. Créer et renommer sur place, le reste
 * dans le panneau. Chaque changement part tout de suite aux actions du serveur (`/admin/arbre`, #774), qui répondent avec
 * l'arbre à jour : la page redessine toujours ce que dit le serveur, jamais ce qu'elle suppose.
 *
 * - Un élément est désigné par son chemin, `exposition[/parcours[/étape]]` : un parcours partagé est à plusieurs endroits.
 *   `-` à la place de l'exposition : dans aucune. Le chemin choisi est dans l'adresse (`/admin#…`).
 * - Les actions partent une par une, avec l'état connu au moment de l'envoi.
 * - Refus ou réseau coupé : l'ancienne valeur revient, le message est près du champ.
 * - Annuler (#777), 8 secondes, la dernière action seulement. Déplacer, renommer, créer : l'action inverse part au serveur.
 *   Supprimer : rien n'est envoyé avant la fin du délai, une nouvelle action ou le départ de la page ; d'ici là, l'élément est
 *   seulement caché (`serveur` : l'arbre reçu ; `arbre` : le même sans les éléments cachés, celui que la page montre).
 *
 * Ce module n'importe rien : SortableJS lui est donné (testé dans assets/lib/navinum-api/tests/musee-admin.test.cjs). Textes posés par `textContent`.
 */
const AUCUNE = '-';
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const PANNE = 'Pas enregistré : le serveur ne répond pas. Vérifie la connexion, puis recommence.';
const DISPARU = 'Pas enregistré : cet élément n’est plus là.';
const SESSION = 'Pas enregistré : ta session est terminée. Recharge la page pour te reconnecter.';

export function h(balise, attributs = {}, ...enfants) {
    const element = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs)) {
        if (null === valeur || undefined === valeur || false === valeur) continue;
        if ('function' === typeof valeur) element.addEventListener(nom, valeur);
        else element.setAttribute(nom, true === valeur ? '' : valeur);
    }
    element.append(...enfants.flat().filter((e) => null !== e && undefined !== e && false !== e));
    return element;
}

/** Les guillemets ne restent pas seuls en bout de ligne. */
export const insecable = (texte) => texte.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»');

export const compter = (n, un, des = `${un}s`) => `${n} ${n > 1 ? des : un}`;

const jour = (date) => date.split('-').reverse().join('/');

/** Dates d'une exposition, en clair. */
export function quand({ debut, fin, terminee }) {
    if (terminee) return `Terminée le ${jour(fin)}`;
    if (debut && fin) return `Du ${jour(debut)} au ${jour(fin)}`;
    if (debut) return `À partir du ${jour(debut)}`;
    return fin ? `Jusqu’au ${jour(fin)}` : 'Sans dates';
}

/** L'élément à ce chemin : { type, objet, exposition, parcours }, ou null s'il n'y est plus. `exposition` null : dans aucune. */
export function trouver(arbre, chemin) {
    const [e, p, s] = String(chemin ?? '').split('/');
    const exposition = arbre.expositions.find((x) => x.id === e) ?? null;
    if (!exposition && AUCUNE !== e) return null;
    if (undefined === p) return exposition && { type: 'exposition', objet: exposition, exposition, parcours: null };
    const parcours = (exposition?.parcours ?? arbre.sans_exposition).find((x) => x.id === p);
    if (!parcours) return null;
    if (undefined === s) return { type: 'parcours', objet: parcours, exposition, parcours };
    const etape = parcours.etapes.find((x) => x.id === s);
    return etape ? { type: 'etape', objet: etape, exposition, parcours } : null;
}

/** Parcours de tout le musée, une fois chacun. */
function tousLesParcours(arbre) {
    return [...new Map([...arbre.expositions.flatMap((e) => e.parcours), ...arbre.sans_exposition].map((p) => [p.id, p])).values()];
}

/** Ne lève jamais d'erreur : { ok, error?, arbre?, page?, element? }. `donnees` absent : lecture. */
export async function requete(adresse, donnees = null) {
    try {
        const corps = donnees && new URLSearchParams(donnees);
        const reponse = await fetch(adresse, {
            cache: 'no-store', // au retour arrière, le navigateur ressortirait l'ancien arbre
            method: corps ? 'POST' : 'GET',
            body: corps,
            headers: { Accept: 'application/json' },
            // Un nom saisi juste avant de suivre un lien est quand même enregistré (limite des navigateurs : 64 Ko)
            keepalive: Boolean(corps) && String(corps).length < 60000,
        });
        if (reponse.redirected || !reponse.headers.get('content-type')?.includes('json')) return { ok: false, error: reponse.redirected ? SESSION : PANNE };
        return { ...await reponse.json(), ok: reponse.ok };
    } catch {
        return { ok: false, error: PANNE };
    }
}

/** L'arbre sans un élément dont la suppression est demandée : { type, id, exposition, portee }. */
export function sans(arbre, { type, id, exposition, portee }) {
    const garder = (p) => !('parcours' === type && p.id === id);
    const alleger = (p) => 'etape' === type ? { ...p, etapes: p.etapes.filter((s) => s.id !== id) } : p;
    return {
        ...arbre,
        sans_exposition: arbre.sans_exposition.filter(garder).map(alleger),
        expositions: arbre.expositions.filter((e) => !('exposition' === type && e.id === id)).map((e) => {
            const parcours = 'exposition' === portee && e.id !== exposition ? e.parcours : e.parcours.filter(garder).map(alleger);
            return { ...e, parcours, pleine: parcours.length >= e.parcours_max, dans_le_portail: e.dans_le_portail && parcours.some((p) => p.etapes.length > 0) };
        }),
    };
}

/** `chemin` découpé : { parent, id }. Le parent d'une exposition est ''. */
const couper = (chemin) => { const i = chemin.lastIndexOf('/'); return { parent: chemin.slice(0, Math.max(i, 0)), id: chemin.slice(i + 1) }; };

/** Les éléments d'une liste, par le chemin de ce qui la contient ('' : les expositions) ; null si elle n'est plus là. */
function liste(arbre, parent) {
    if ('' === parent) return arbre.expositions;
    if (AUCUNE === parent) return arbre.sans_exposition;
    const t = trouver(arbre, parent);
    return t && ('exposition' === t.type ? t.objet.parcours : t.objet.etapes);
}

/** Pourquoi ce parcours ne peut pas aller dans cette exposition, ou null. */
function empechement(arbre, chemin, parent) {
    const de = couper(chemin);
    if (parent === de.parent) return null;
    const e = arbre.expositions.find((x) => x.id === parent);
    if (!e) return 'Un parcours ne se range pas dans « Dans aucune exposition ».';
    if (e.parcours.some((p) => p.id === de.id)) return `Ce parcours est déjà dans « ${e.libelle} ».`;
    return e.pleine ? `« ${e.libelle} » est pleine : ${e.parcours_max} parcours au maximum. Retires-en un d’abord.` : null;
}

/** `Sortable` : SortableJS, sans lui on ne glisse pas ; `delai` : temps pour annuler, en millisecondes. */
export function monterMusee(racine, { envoyer = requete, Sortable = null, delai = 8000 } = {}) {
    const { adresses, catalogue, jeton } = JSON.parse(racine.dataset.musee);
    const $ = (nom) => racine.querySelector(`[data-${nom}]`);
    const [page, zone, panneau, voile, message, replier, nouvelle] = ['page', 'arbre', 'panneau', 'voile', 'message', 'replier', 'nouvelle'].map($);
    const etroit = window.matchMedia?.('(max-width: 1199.98px)');
    const telephone = window.matchMedia?.('(max-width: 767.98px), (max-height: 480px)').matches;

    let serveur = null;
    let arbre = null;
    let supprimes = []; // suppressions demandées, sans réponse du serveur
    let enSursis = null; // la dernière, pas encore envoyée
    let defaire = null; // ce que fait « Annuler »
    let glisse = null; // geste en cours : chemin de l'élément
    let listes = []; // SortableJS, une par liste
    let choix = null; // chemin de l'élément ouvert dans le panneau
    let fiche = null; // { maj } : le panneau ouvert
    let edition = null; // nom en cours de saisie dans l'arbre
    let refus = null; // { chemin, texte } : sous le nom qui n'a pas pu changer
    let replies = null; // expositions repliées
    let file = Promise.resolve();
    let enAttente = 0; // actions pas encore parties
    let enCours = 0; // actions sans réponse
    let minuteur = 0;
    let dessine = false;
    let appuye = false;
    let aRedessiner = false;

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
        arbre = supprimes.reduce(sans, serveur);
    }

    /** Une demande après l'autre. */
    function enFile(travail) {
        enCours += 1;
        const tour = file.then(travail);
        file = tour.catch(() => ({ ok: false })).then((reponse) => { enCours -= 1; return reponse; });
        return tour;
    }

    /** Envoie la suppression en attente : elle ne s'annule plus. */
    function solder() {
        const s = enSursis;
        if (!s) return;
        enSursis = null;
        taire();
        enFile(async () => {
            const reponse = await envoyer(...s.demande);
            supprimes = supprimes.filter((x) => x !== s);
            recevoir(reponse.arbre ?? (reponse.ok ? sans(serveur, s) : null));
            dessiner();
            if (!reponse.ok) dire(`« ${s.nom} » n’est pas supprimé. ${reponse.error}`);
            return reponse;
        });
    }

    /**
     * `preparer` est appelé quand vient le tour de l'action : [adresse, données], null si l'élément n'existe plus, ou une réponse
     * toute faite ({ ok, … }) s'il n'y a rien à envoyer. `inverse(reponse)` renvoie ce que fera « Annuler ».
     */
    function agir(preparer, texte, inverse = null) {
        solder();
        taire();
        enAttente += 1;
        return enFile(async () => {
            let demande;
            try { demande = await preparer(); } finally { enAttente -= 1; }
            if (demande && !Array.isArray(demande)) return demande;
            const reponse = demande ? await envoyer(adresses.arbre + demande[0], { ...demande[1], _token: jeton }) : { ok: false, error: DISPARU };
            recevoir(reponse.arbre);
            if (reponse.ok) dire('function' === typeof texte ? texte(reponse) : texte, inverse?.(reponse));
            return reponse;
        });
    }

    /** Résultat d'une action partie d'ailleurs que d'un champ : l'arbre redessiné, ou le refus. */
    async function montrer(action, cle) {
        const reponse = await action;
        dessiner();
        if (!reponse.ok) dire(reponse.error);
        if (cle && [document.body, null].includes(document.activeElement)) viser(cle);
        return reponse;
    }

    const surElement = (chemin, action, donnees) => () => {
        const t = trouver(arbre, chemin);
        return t && [`/${t.type}/${t.objet.id}/${action}`, { ...donnees, etat: t.objet.etat }];
    };
    function renommer(chemin, nom, texte = 'Nom enregistré', annulable = true) {
        let ancien = '';
        return agir(() => {
            const t = trouver(arbre, chemin);
            if (t) ancien = 'etape' === t.type ? t.objet.titre_saisi ?? '' : t.objet.libelle;
            return surElement(chemin, 'renommer', { nom })();
        }, texte, () => annulable ? () => montrer(renommer(chemin, ancien, 'Ancien nom remis', false), `nom:${chemin}`) : null);
    }

    /** Annule une création : supprime l'élément, s'il est toujours vide. */
    function retirer(chemin) {
        const { parent } = couper(chemin);
        montrer(agir(async () => {
            const t = trouver(arbre, chemin);
            if (!t) return null;
            const reponse = await envoyer(adresseDuBilan(t));
            if (!reponse.ok) { recevoir(reponse.arbre); return reponse; }
            const { bilan } = reponse;
            if ('etape' !== t.type && [bilan.jeux, bilan.parcours_supprimes, bilan.parcours_gardes, bilan.expositions].some((x) => x?.length)) return { ok: false, error: 'Pas annulé : quelqu’un d’autre s’en sert déjà.' };
            return demandeDeSuppression(t, bilan);
        }, 'Création annulée'), `plus:${parent}`);
    }

    // --- Déplacer -------------------------------------------------------------------------------------------------

    /**
     * Range un élément dans `parent` : devant `avant` (null : à la fin), ou `pas` places plus loin. La place est cherchée au
     * tour de l'action, dans l'arbre laissé par la précédente.
     */
    async function deplacer(chemin, parent, { avant = null, pas = 0 }, cle = 'poignee:', annulable = true) {
        const de = couper(chemin);
        const arrivee = parent ? `${parent}/${de.id}` : de.id;
        let retour = null;
        const reponse = await agir(() => {
            const t = trouver(arbre, chemin);
            const depart = liste(arbre, de.parent);
            const freres = liste(arbre, parent);
            if (!t || !freres) return null;
            const rang = depart.indexOf(t.objet);
            const autres = freres.filter((x) => x.id !== de.id);
            const devant = autres.findIndex((x) => x.id === avant);
            const position = pas ? rang + pas : devant < 0 ? autres.length : devant;
            if (parent === de.parent && (position === rang || position < 0 || position > autres.length)) return { ok: true, rien: true };
            retour = depart[rang + 1]?.id ?? null;
            const place = (p) => '' === p || AUCUNE === p ? '' : trouver(arbre, p)?.objet.place ?? '';
            const seul = (p) => AUCUNE === p ? '' : p;
            return [`/${t.type}/${de.id}/deplacer`, {
                position, etat: t.objet.etat,
                ...('exposition' === t.type ? { place: arbre.place } : { place_depart: place(de.parent), place_arrivee: place(parent) }),
                ...('parcours' === t.type && { depuis: seul(de.parent), vers: seul(parent) }),
                ...('etape' === t.type && { vers: couper(parent).id }),
            }];
        }, () => {
            const t = trouver(arbre, arrivee);
            if (!t) return 'Déplacé';
            const freres = liste(arbre, parent);
            const conteneur = 'etape' === t.type ? t.parcours : 'parcours' === t.type ? t.exposition : null;
            const dans = conteneur ? `, dans « ${conteneur.libelle} »` : '';
            return `${annulable ? '' : 'Déplacement annulé. '}« ${nomDe(t)} » : place ${freres.indexOf(t.objet) + 1} sur ${freres.length}${dans}`;
        }, () => annulable ? () => deplacer(arrivee, de.parent, { avant: retour }, cle, false) : null);
        if (reponse.ok && !reponse.rien) {
            replies.delete(arrivee.split('/')[0]);
            const suit = choix === chemin || choix?.startsWith(`${chemin}/`);
            if (suit && arrivee !== chemin) {
                // L'élément ouvert a changé d'adresse : le panneau le suit, le clavier reste où il était
                const actif = panneau.contains(document.activeElement) ? document.activeElement.id : null;
                const suivi = arrivee + choix.slice(chemin.length);
                choix = null;
                fiche = null;
                dessiner();
                choisir(suivi, 'fiche', false);
                if (null !== actif) (actif && document.getElementById(actif) || panneau).focus({ preventScroll: true });
                return reponse;
            }
        }
        dessiner();
        if (!reponse.ok) dire(reponse.error);
        else if (reponse.rien && pas) dire(pas < 0 ? 'Déjà en premier.' : 'Déjà en dernier.');
        if ([document.body, null].includes(document.activeElement)) viser(cle + (reponse.ok ? arrivee : chemin));
        return reponse;
    }

    /** Un parcours dans aucune exposition n'a pas de rang : l'ordre se règle une fois rangé. */
    const ordonnable = (chemin) => AUCUNE !== couper(chemin).parent;

    function poignee(chemin, texte, genre) {
        const jeu = 'etape' === genre;
        const pas = { ArrowUp: -1, ArrowDown: 1, ...(jeu && { ArrowLeft: -1, ArrowRight: 1 }) };
        return h('button', {
            type: 'button', class: `adm-icone adm-poignee adm-poignee-${genre}`, 'data-cle': `poignee:${chemin}`, 'aria-label': `Déplacer « ${texte} »`,
            title: ordonnable(chemin) ? 'Glisser, ou flèches du clavier' : 'Glisser dans une exposition',
            'aria-keyshortcuts': ordonnable(chemin) ? Object.keys(pas).join(' ') : null,
            click: () => choisir(chemin),
            keydown: (e) => {
                if (!pas[e.key] || !ordonnable(chemin) || e.altKey || e.ctrlKey || e.metaKey) return;
                e.preventDefault();
                deplacer(chemin, couper(chemin).parent, { pas: pas[e.key] });
            },
        }, h('i', { class: 'bi bi-grip-vertical', 'aria-hidden': 'true' }));
    }

    /** Rend les listes glissables. La page est redessinée après chaque geste : SortableJS ne décide que de la place montrée. */
    function brancherGlisser() {
        listes.forEach((l) => l.destroy());
        listes = [];
        if (!Sortable) return;
        const doux = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const brancher = (element, genre, glissable, parent) => {
            element.dataset.dans = parent;
            listes.push(Sortable.create(element, {
                handle: `.adm-poignee-${genre}`, draggable: glissable, animation: doux ? 120 : 0,
                // Le même geste partout, sans le glisser-déposer du navigateur, qui ne marche pas au doigt
                forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4,
                // Au doigt : appui court d'abord. Un balayage qui commence sur une poignée fait défiler la page
                delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6,
                scrollSensitivity: 70, scrollSpeed: 14, emptyInsertThreshold: 60,
                ghostClass: 'adm-fantome', fallbackClass: 'adm-volant',
                sort: AUCUNE !== parent,
                group: { name: genre, put: (vers, de, e) => genre === de.options.group.name && ('parcours' !== genre || null === empechement(arbre, e.dataset.chemin, vers.el.dataset.dans)) },
                onClone: (e) => { if ('exposition' === genre) resserrer(e.item); }, // avant l'image qui suit le doigt
                onStart: (e) => commencer(e.item.dataset.chemin, genre),
                onEnd: finir,
            }));
        };
        brancher(zone, 'exposition', '.adm-expo[data-chemin]', '');
        zone.querySelectorAll('.adm-liste > ul').forEach((ul) => brancher(ul, 'parcours', '.adm-rangee', ul.closest('.adm-expo').dataset.chemin ?? AUCUNE));
        zone.querySelectorAll('.adm-jeux').forEach((ol) => brancher(ol, 'etape', '.adm-jeu', ol.closest('.adm-rangee').dataset.chemin));
    }

    let survol = { section: null, minuteur: 0 };

    const sectionSous = (e) => {
        const point = e.changedTouches?.[0] ?? e;
        return document.elementFromPoint?.(point.clientX, point.clientY)?.closest('.adm-expo') ?? null;
    };

    /** On range des expositions repliées, sinon la voisine est hors de l'écran. Celle qu'on tient reste sous le doigt. */
    function resserrer(section) {
        const y = section.getBoundingClientRect().top;
        const ecart = () => section.getBoundingClientRect().top - y;
        racine.classList.add('adm-resserre');
        window.scrollBy({ top: ecart(), behavior: 'instant' });
        zone.style.paddingTop = `${Math.max(0, -ecart())}px`;
    }

    function commencer(chemin, genre) {
        glisse = chemin;
        racine.classList.add('adm-glisse');
        if ('parcours' === genre) {
            zone.querySelectorAll('.adm-expo').forEach((s) => s.classList.toggle('adm-refusee', null !== empechement(arbre, chemin, s.dataset.chemin ?? AUCUNE)));
        }
        if ('exposition' !== genre) document.addEventListener('pointermove', survoler);
    }

    /** Une exposition repliée s'ouvre quand on reste dessus. */
    function survoler(e) {
        const section = sectionSous(e);
        if (section === survol.section) return;
        clearTimeout(survol.minuteur);
        survol = { section, minuteur: 0 };
        const contenu = section?.querySelector('.adm-liste[hidden]');
        if (!contenu || section.classList.contains('adm-refusee')) return;
        survol.minuteur = setTimeout(() => { contenu.hidden = false; replies.delete(section.dataset.chemin); }, 500);
    }

    function finir({ item, to, originalEvent }) {
        const chemin = glisse;
        const section = originalEvent && sectionSous(originalEvent);
        document.removeEventListener('pointermove', survoler);
        clearTimeout(survol.minuteur);
        survol = { section: null, minuteur: 0 };
        glisse = null;
        const y = item.getBoundingClientRect().top;
        racine.classList.remove('adm-glisse', 'adm-resserre');
        zone.style.paddingTop = '';
        window.scrollBy({ top: item.getBoundingClientRect().top - y, behavior: 'instant' }); // listes rouvertes : on reste sur l'élément posé
        zone.querySelectorAll('.adm-refusee').forEach((s) => s.classList.remove('adm-refusee'));
        const non = 'parcours' === trouver(arbre, chemin)?.type && section ? empechement(arbre, chemin, section.dataset.chemin ?? AUCUNE) : null;
        if (non) {
            dessiner(); // l'élément revient à sa place
            dire(non);
            return;
        }
        let suivant = item.nextElementSibling;
        while (suivant && !suivant.dataset.chemin) suivant = suivant.nextElementSibling;
        deplacer(chemin, to.dataset.dans, { avant: suivant ? couper(suivant.dataset.chemin).id : null });
    }

    // --- Supprimer ------------------------------------------------------------------------------------------------

    const adresseDuBilan = (t) => `${adresses.arbre}/${t.type}/${t.objet.id}/bilan${'parcours' === t.type && t.exposition ? `?exposition=${t.exposition.id}` : ''}`;

    const demandeDeSuppression = (t, bilan, portee = '') => [`/${t.type}/${t.objet.id}/supprimer`, {
        etat: bilan.etat,
        ...('parcours' === t.type && { exposition: t.exposition?.id ?? '', portee, confirme: 'partout' === portee ? '1' : '' }),
    }];

    /** Cache l'élément et laisse le temps d'annuler. */
    function mettreEnSursis(chemin, bilan, portee) {
        const t = trouver(arbre, chemin);
        const { parent, id } = couper(chemin);
        const freres = liste(arbre, parent);
        const voisin = freres[freres.indexOf(t.objet) + 1] ?? freres[freres.indexOf(t.objet) - 1];
        const [adresse, donnees] = demandeDeSuppression(t, bilan, portee);
        const s = { type: t.type, id, exposition: t.exposition?.id, portee, nom: nomDe(t), demande: [adresses.arbre + adresse, { ...donnees, _token: jeton }] };
        solder();
        enSursis = s;
        supprimes.push(s);
        recevoir();
        dessiner(); // ferme aussi le panneau
        dire('exposition' === portee ? `« ${s.nom} » retiré de cette exposition` : `Supprimé : « ${s.nom} »`, () => {
            enSursis = null;
            supprimes = supprimes.filter((x) => x !== s);
            recevoir();
            dessiner();
            viser(`nom:${chemin}`);
            dire(`« ${s.nom} » est gardé`);
        });
        viser(voisin ? `nom:${parent ? `${parent}/` : ''}${voisin.id}` : parent && AUCUNE !== parent ? `nom:${parent}` : 'plus:');
    }

    function corbeille(chemin, texte) {
        return h('button', { type: 'button', class: 'adm-icone adm-corbeille', 'data-cle': `corbeille:${chemin}`, 'aria-label': `Supprimer « ${texte} »`, title: 'Supprimer', click: () => choisir(chemin, 'supprimer') },
            h('i', { class: 'bi bi-trash3', 'aria-hidden': 'true' }));
    }

    async function charger() {
        if (!arbre) zone.replaceChildren(h('p', { class: 'adm-vide' }, 'Chargement…'));
        const reponse = await envoyer(adresses.arbre);
        if (!reponse.arbre) {
            if (!arbre) {
                zone.replaceChildren(h('div', { class: 'adm-vide', role: 'alert' }, h('p', {}, 'La programmation n’a pas pu être chargée.'),
                    h('button', { type: 'button', class: 'btn btn-primary', click: charger }, 'Réessayer')));
            }
            return;
        }
        recevoir(reponse.arbre);
        replies ??= new Set(telephone ? arbre.expositions.slice(1).map((e) => e.id) : []);
        dessiner();
        if (!choix) ouvrirAdresse();
    }

    // --- Saisie d'un nom dans l'arbre -----------------------------------------------------------------------------

    /** `chemin` : élément renommé ; sinon création dans `dans` (exposition, ou '' pour une nouvelle exposition). */
    function editer({ chemin = null, dans = null, valeur = '', etiquette }) {
        refus = null;
        const erreur = h('p', { class: 'adm-erreur', role: 'alert' });
        const champ = h('input', {
            class: 'form-control', value: valeur, maxlength: 255, autocomplete: 'off', 'aria-label': etiquette, placeholder: chemin ? null : etiquette,
            keydown: (e) => {
                if ('Enter' === e.key) { e.preventDefault(); valider(cette); }
                if ('Escape' === e.key) { e.preventDefault(); e.stopPropagation(); quitter(cette, true); }
            },
            // Fenêtre quittée : le champ garde le focus, rien n'est envoyé
            blur: () => { if (!dessine && document.activeElement !== champ) valider(cette); },
        });
        const cette = { chemin, dans, champ, erreur, initial: valeur, envoi: false, bloc: h('div', { class: 'adm-edition' }, champ, erreur) };
        edition = cette;
        dessiner();
        champ.focus();
        champ.select();
        champ.scrollIntoView?.({ block: 'nearest' });
    }

    function quitter(cette, clavier = false) {
        if (edition !== cette) return;
        edition = null;
        dessiner();
        if (clavier) viser(cette.chemin ? `nom:${cette.chemin}` : `plus:${cette.dans}`);
    }

    async function valider(cette) {
        const nom = cette.champ.value;
        if (cette.envoi || edition !== cette) return;
        if (cette.chemin ? nom === cette.initial : !nom.trim()) { quitter(cette, document.activeElement === cette.champ); return; }
        cette.envoi = true;
        cette.champ.readOnly = true;
        cette.erreur.textContent = '';
        const { chemin, dans } = cette;
        const reponse = await (chemin ? renommer(chemin, nom) : agir(() => {
            const parent = dans ? trouver(arbre, dans)?.objet : arbre;
            return parent && [dans ? `/exposition/${dans}/parcours` : '/exposition', { nom, place: parent.place }];
        }, dans ? 'Parcours créé' : 'Exposition créée', ({ element }) => () => retirer([dans, element.id].filter(Boolean).join('/'))));
        const encore = edition === cette;
        const libre = document.activeElement === cette.champ || document.activeElement === document.body;
        if (!reponse.ok && !chemin) {
            // Rien à remettre : la saisie reste, avec son message
            if (!encore) { dessiner(); dire(reponse.error); return; }
            cette.envoi = false;
            cette.champ.readOnly = false;
            cette.erreur.textContent = reponse.error;
            dessiner();
            return;
        }
        if (encore) edition = null;
        refus = reponse.ok ? null : { chemin, texte: reponse.error };
        dessiner();
        if (libre) viser(`nom:${chemin ?? [dans, reponse.element.id].filter(Boolean).join('/')}`);
    }

    // --- Dessin de l'arbre ----------------------------------------------------------------------------------------

    const viser = (cle) => [...page.querySelectorAll('[data-cle]')].find((e) => e.dataset.cle === cle)?.focus();

    const nomDe = (t) => 'etape' === t.type ? t.objet.titre : t.objet.libelle;

    /** Bouton du nom (ouvre le panneau) et crayon, ou le champ de saisie à leur place. */
    function nom(chemin, contenu, texte) {
        if (edition?.chemin === chemin) return edition.bloc;
        const saisir = () => editer({ chemin, valeur: texte, etiquette: `Nouveau nom de « ${texte} »` });
        return h('span', { class: 'adm-nom' },
            h('button', {
                type: 'button', class: 'adm-nom-bouton', 'data-cle': `nom:${chemin}`, 'aria-current': chemin === choix ? 'true' : null,
                click: () => choisir(chemin),
                keydown: (e) => { if ('F2' === e.key) { e.preventDefault(); saisir(); } },
            }, contenu),
            h('button', { type: 'button', class: 'adm-icone adm-crayon', 'data-cle': `crayon:${chemin}`, 'aria-label': `Renommer « ${texte} »`, title: 'Renommer', click: saisir },
                h('i', { class: 'bi bi-pencil', 'aria-hidden': 'true' })),
            refus?.chemin === chemin && h('p', { class: 'adm-erreur', role: 'alert' }, refus.texte));
    }

    const plus = (cle, texte, click) => h('button', { type: 'button', class: 'adm-plus', 'data-cle': `plus:${cle}`, click }, texte);

    /** `pasPlace` : en carte, ce parcours n'y a pas encore de place (#875). */
    function dessinerParcours(base, p, pasPlace = false) {
        const chemin = `${base}/${p.id}`;
        return h('li', { class: 'adm-rangee', 'data-chemin': chemin },
            h('div', { class: 'adm-rangee-tete' }, poignee(chemin, p.libelle, 'parcours'), nom(chemin, p.libelle, p.libelle)),
            corbeille(chemin, p.libelle),
            pasPlace && h('p', { class: 'adm-a-placer' }, 'Pas encore sur la carte : donne-lui une place, sur la page du parcours.'),
            h('ol', { class: 'adm-jeux' },
                p.etapes.map((e, i) => h('li', { class: 'adm-jeu', 'data-chemin': `${chemin}/${e.id}` },
                    poignee(`${chemin}/${e.id}`, e.titre, 'etape'), nom(`${chemin}/${e.id}`, [h('span', { class: 'adm-rang' }, String(i + 1)), ` ${e.titre}`], e.titre), corbeille(`${chemin}/${e.id}`, e.titre))),
                h('li', {}, plus(chemin, 'Ajouter un jeu', () => choisir(chemin, 'catalogue')))));
    }

    function dessinerExposition(e) {
        const plie = replies.has(e.id);
        const jeux = e.parcours.reduce((n, p) => n + p.etapes.length, 0);
        const infos = e.en_preparation && !e.terminee ? 'En préparation : cachée aux visiteurs' // dit aussi quand elle est repliée (#818)
            : plie ? `${e.parcours.length} parcours, ${compter(jeux, 'jeu', 'jeux')}`
                : jeux || e.terminee ? quand(e) : 'Pas encore dans le portail : ajoute un jeu';
        return h('section', { class: 'adm-expo', 'data-chemin': e.id },
            h('div', { class: 'adm-expo-tete' },
                poignee(e.id, e.libelle, 'exposition'),
                h('span', { class: 'adm-vignette' }, e.logo && h('img', { src: e.logo, alt: '', loading: 'lazy', error: (x) => x.target.remove() })),
                h('div', { class: 'adm-expo-textes' }, h('h2', {}, nom(e.id, e.libelle, e.libelle)), h('span', { class: 'adm-infos' }, infos)),
                false !== e.supprimable && corbeille(e.id, e.libelle),
                h('button', {
                    type: 'button', class: 'adm-icone adm-pli', 'data-cle': `pli:${e.id}`, 'aria-expanded': plie ? 'false' : 'true', 'aria-label': `Parcours de « ${e.libelle} »`, title: plie ? 'Déplier' : 'Replier',
                    click: () => { if (plie) replies.delete(e.id); else replies.add(e.id); dessiner(); },
                })),
            h('div', { class: 'adm-liste', hidden: plie },
                h('ul', {}, e.parcours.map((p) => dessinerParcours(e.id, p, e.hors_carte?.includes(p.id)))),
                h('div', { class: 'adm-pied' }, edition?.dans === e.id ? edition.bloc
                    : e.pleine ? `Exposition pleine : ${e.parcours.length} parcours sur ${e.parcours_max}`
                        : plus(e.id, 'Ajouter un parcours', () => editer({ dans: e.id, etiquette: 'Nom du nouveau parcours' })))));
    }

    function creerExposition() {
        editer({ dans: '', etiquette: 'Nom de la nouvelle exposition' });
    }

    function dessiner() {
        // Un clic commencé pendant l'enregistrement doit retrouver son bouton
        if (appuye || glisse) { aRedessiner = true; return; }
        aRedessiner = false;
        const { expositions, sans_exposition: libres } = arbre;
        const parcours = tousLesParcours(arbre);
        $('compte').textContent = `${compter(expositions.length, 'exposition')}, ${parcours.length} parcours, ${compter(parcours.reduce((n, p) => n + p.etapes.length, 0), 'jeu placé', 'jeux placés')}.`;
        const toutPlie = expositions.every((e) => replies.has(e.id));
        replier.hidden = expositions.length < 2;
        replier.textContent = toutPlie ? 'Tout déplier' : 'Tout replier';
        const vide = !expositions.length && !libres.length;
        nouvelle.hidden = vide;

        const actif = zone.contains(document.activeElement) ? document.activeElement : null;
        const selection = actif && actif === edition?.champ ? [actif.selectionStart, actif.selectionEnd] : null;
        dessine = true;
        zone.replaceChildren(...[
            ...expositions.map(dessinerExposition),
            '' === edition?.dans && h('div', { class: 'adm-expo' }, edition.bloc),
            vide && !edition && h('div', { class: 'adm-vide' }, h('h2', { class: 'h5' }, 'Ton musée est vide'),
                h('p', {}, 'Une exposition contient des parcours, et un parcours contient des jeux. Crée ta première exposition, puis ajoute le reste au même endroit.'),
                h('button', { type: 'button', class: 'btn btn-primary', 'data-cle': 'plus:', click: creerExposition }, 'Créer une exposition')),
            libres.length > 0 && h('section', { class: 'adm-expo' },
                h('div', { class: 'adm-expo-tete' }, h('div', { class: 'adm-expo-textes' }, h('h2', {}, 'Dans aucune exposition'), h('span', { class: 'adm-infos' }, 'Le portail ne montre pas ces parcours'))),
                h('div', { class: 'adm-liste' }, h('ul', {}, libres.map((p) => dessinerParcours(AUCUNE, p))))),
        ].filter(Boolean));
        if (selection) {
            actif.focus();
            actif.setSelectionRange(...selection);
        } else if (actif && !actif.isConnected && actif.dataset.cle) {
            viser(actif.dataset.cle);
        }
        dessine = false;
        brancherGlisser();

        if (choix && !trouver(arbre, choix)) fermer();
        fiche?.maj();
        marquer();
    }

    /** Marque l'élément ouvert, sans redessiner l'arbre. */
    function marquer() {
        zone.querySelectorAll('[data-chemin]').forEach((e) => e.classList.toggle('adm-choisi', e.dataset.chemin === choix));
        zone.querySelectorAll('.adm-nom-bouton').forEach((e) => {
            if (e.dataset.cle === `nom:${choix}`) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current');
        });
    }

    // --- Panneau --------------------------------------------------------------------------------------------------

    /** `mode` : 'fiche', 'catalogue' (ajouter un jeu) ou 'supprimer'. */
    function choisir(chemin, mode = 'fiche', viserPanneau = true) {
        const t = trouver(arbre, chemin);
        if (!t) return;
        choix = chemin;
        fiche = { fiche: panneauFiche, catalogue: panneauCatalogue, supprimer: panneauSupprimer }[mode](chemin, t);
        panneau.hidden = false;
        panneau.scrollTop = 0;
        window.history.replaceState(window.history.state, '', `#${chemin}`);
        marquer();
        recouvrir();
        if (viserPanneau) panneau.focus({ preventScroll: true });
    }

    function fermer() {
        const dedans = panneau.contains(document.activeElement);
        const chemin = choix;
        choix = null;
        fiche = null;
        panneau.hidden = true;
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
        recouvrir();
        marquer();
        if (dedans) viser(`nom:${chemin}`);
    }

    /** Écran étroit : le panneau passe par-dessus la page, qui ne répond plus tant qu'il est ouvert. */
    function recouvrir() {
        const dessus = null !== choix && Boolean(etroit?.matches);
        voile.hidden = !dessus;
        [page, ...document.querySelectorAll('.adm-colonne, .adm-haut')].forEach((e) => e.toggleAttribute('inert', dessus));
        if (dessus) { panneau.setAttribute('role', 'dialog'); panneau.setAttribute('aria-modal', 'true'); } else { panneau.removeAttribute('role'); panneau.removeAttribute('aria-modal'); }
    }

    function entete(genre) {
        const titre = h('h2', { class: 'h5' });
        const bloc = h('div', { class: 'adm-panneau-tete' }, h('div', {}, h('p', {}, genre), titre),
            h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Fermer', click: fermer }));
        return { bloc, titrer: (texte) => { titre.textContent = texte; panneau.setAttribute('aria-label', `${genre} : ${texte}`); } };
    }

    /** Un champ enregistré dès qu'on le quitte. `lire` : sa valeur connue ; `enregistrer` : envoie la saisie. */
    function champ(chemin, libelle, saisie, lire, enregistrer, aide = null) {
        const id = `adm-${libelle.replace(/\W/g, '')}`;
        const erreur = h('p', { class: 'adm-erreur', role: 'alert', id: `${id}-erreur` });
        saisie.id = id;
        saisie.setAttribute('aria-describedby', `${id}-erreur${aide ? ` ${id}-aide` : ''}`);
        const date = 'date' === saisie.type;
        const valeur = () => { const t = trouver(arbre, chemin); return t ? lire(t.objet) : saisie.value; };
        let envoyee = null;
        let attente = 0;
        const signaler = (texte) => {
            erreur.textContent = texte;
            saisie.setAttribute('aria-invalid', texte ? 'true' : 'false');
            if (texte && !saisie.isConnected) dire(texte);
        };
        const envoi = async () => {
            clearTimeout(attente);
            if (saisie.validity?.badInput) {
                saisie.value = valeur();
                signaler('Date incomplète : l’ancienne est gardée.');
                return;
            }
            const saisi = saisie.value;
            if (saisi === envoyee || saisi === valeur()) return;
            envoyee = saisi;
            signaler('');
            const reponse = await enregistrer(saisi);
            envoyee = null;
            // Rien d'autre saisi entre-temps : la valeur du serveur, l'ancienne après un refus
            if (saisie.value === saisi) saisie.value = valeur();
            if (!reponse.ok) signaler(reponse.error);
            dessiner();
        };
        saisie.addEventListener('blur', envoi);
        saisie.addEventListener('change', () => {
            clearTimeout(attente);
            // Une date tapée au clavier change à chaque chiffre : on attend la fin de l'année
            if (!date) envoi();
            else attente = setTimeout(() => { if (!saisie.validity?.badInput && !/^0/.test(saisie.value)) envoi(); }, 900);
        });
        saisie.addEventListener('keydown', (e) => {
            if ('Enter' === e.key && 'TEXTAREA' !== saisie.tagName) { e.preventDefault(); envoi(); }
            if ('Escape' === e.key && saisie.value !== valeur()) { e.preventDefault(); e.stopPropagation(); clearTimeout(attente); saisie.value = valeur(); signaler(''); }
        });
        saisie.value = valeur();
        return {
            bloc: h('div', { class: 'adm-champ' }, h('label', { class: 'form-label', for: id }, libelle), saisie, erreur, aide && h('p', { class: 'form-text', id: `${id}-aide` }, aide)),
            maj: () => { if (document.activeElement !== saisie && null === envoyee) saisie.value = valeur(); },
        };
    }

    const lien = (texte, href, { fort = false, dehors = false } = {}) => h('a', { class: `btn ${fort ? 'btn-primary' : 'btn-outline-secondary'}`, href, target: dehors ? '_blank' : null }, texte);

    /** Liens et avertissements : refaits à chaque changement, ils dépendent du reste de l'arbre. */
    function suite({ type, objet, exposition: e, parcours: p }) {
        const adresse = (modele, a, b = '') => adresses[modele].replace(A, a).replace(B, b);
        const visible = e?.dans_le_portail && (!p || p.etapes.length > 0);
        const portail = visible ? lien('Voir dans le portail', adresse('portail', encodeURIComponent(e.slug)) + [p?.slug, 'etape' === type ? objet.slug : null].filter(Boolean).map((s) => `/${encodeURIComponent(s)}`).join(''), { dehors: true })
            : h('p', { class: 'form-text' }, !e ? 'Pas dans le portail : ce parcours n’est dans aucune exposition.'
                : e.terminee ? 'Exposition terminée : elle n’est plus dans le portail.' : e.en_preparation ? 'En préparation : les visiteurs ne la voient pas.' : 'Pas encore dans le portail : ajoute un jeu.');
        const qr = e ? `?exposition=${e.id}` : null;
        const liens = {
            exposition: () => [lien('Scène dans le portail', adresse('expositionScene', e.id)), portail, lien('Tous les réglages', adresse('exposition', e.id))],
            parcours: () => [qr && p.etapes.length > 0 && lien('QR codes à imprimer', adresse('planche', p.id) + qr, { dehors: true }), portail,
                lien('Page du parcours', adresse('parcours', p.id), { fort: true }), lien('Tous les réglages', adresse('parcoursFiche', p.id))],
            etape: () => [lien('Régler le jeu', adresse('reglages', p.id, objet.id), { fort: true }), lien('Scène dans le portail', adresse('scene', p.id, objet.id)),
                qr && lien('QR code', adresse('qr', p.id, objet.id) + qr, { dehors: true }), portail],
        };
        return h('div', { class: 'adm-suite' },
            'exposition' === type && e.sans_borne.length > 0 && h('p', { class: 'alert alert-warning mb-0' },
                `Sur place, les jeux s’ouvrent sur un appareil partagé. Pas prévu pour : ${e.sans_borne.map((j) => `« ${j} »`).join(', ')}.`),
            'exposition' !== type && p.partage && h('p', { class: 'form-text' }, 'Ce parcours est dans plusieurs expositions : un changement vaut pour toutes.'),
            liens[type]());
    }

    function panneauFiche(chemin, t) {
        const { bloc, titrer } = entete({ exposition: 'Exposition', parcours: 'Parcours', etape: 'Jeu' }[t.type]);
        const texte = (attributs = {}) => h('input', { class: 'form-control', type: 'text', maxlength: 255, autocomplete: 'off', ...attributs });
        const modifier = (nomDuChamp, dit) => (valeur) => agir(surElement(chemin, 'modifier', { champ: nomDuChamp, valeur }), dit);
        const champs = ['etape' === t.type
            ? champ(chemin, 'Titre dans le portail', texte(), (o) => o.titre, (v) => renommer(chemin, v), `Jeu du catalogue : ${t.objet.interactif.libelle}. Vide : le titre du jeu.`)
            : champ(chemin, 'Nom', texte(), (o) => o.libelle, (v) => renommer(chemin, v))];
        if ('exposition' === t.type) {
            const mode = h('select', { class: 'form-select' }, h('option', { value: 'en_ligne' }, 'En ligne'), h('option', { value: 'sur_place' }, 'Sur place'));
            const visible = h('select', { class: 'form-select' }, h('option', { value: '0' }, 'Montrée'), h('option', { value: '1' }, 'En préparation, cachée'));
            champs.push(
                champ(chemin, 'Début', texte({ type: 'date' }), (o) => o.debut ?? '', modifier('debut', 'Dates enregistrées')),
                champ(chemin, 'Fin', texte({ type: 'date' }), (o) => o.fin ?? '', modifier('fin', 'Dates enregistrées')),
                champ(chemin, 'Présentation', h('textarea', { class: 'form-control', rows: 4, placeholder: 'Une phrase pour donner envie' }), (o) => (o.synopsis ?? '').replace(/\r\n?/g, '\n'), modifier('synopsis', 'Présentation enregistrée')),
                champ(chemin, 'Où joue-t-on ?', mode, (o) => o.mode, modifier('mode', 'Mode enregistré')),
                champ(chemin, 'Pour les visiteurs', visible, (o) => (o.en_preparation ? '1' : '0'), modifier('en_preparation', 'Enregistré'), 'En préparation : ni elle ni ses jeux ne s’ouvrent, même par un QR code.'),
            );
        }
        let bas = h('div');
        const rang = ranger(chemin, t.type);
        const supprimer = 'exposition' !== t.type || false !== t.objet.supprimable
            ? h('div', { class: 'adm-suite' }, h('button', { type: 'button', class: 'btn btn-outline-danger', click: () => choisir(chemin, 'supprimer') }, 'Supprimer…')) : '';
        panneau.replaceChildren(bloc, ...champs.map((c) => c.bloc), rang.bloc, bas, supprimer);
        const maj = () => {
            const ici = trouver(arbre, chemin);
            titrer(nomDe(ici));
            champs.forEach((c) => c.maj());
            rang.maj(ici);
            const neuf = suite(ici);
            if (!neuf.isEqualNode(bas)) { bas.replaceWith(neuf); bas = neuf; }
        };
        maj();
        return { maj };
    }

    /** Déplacer sans glisser : un rang plus tôt ou plus tard, ou dans une autre exposition, un autre parcours. */
    function ranger(chemin, type) {
        const { parent, id } = couper(chemin);
        const bouton = (idBouton, texte, pas, aide) => h('button', {
            type: 'button', class: 'btn btn-outline-secondary', id: idBouton, title: aide,
            click: (e) => { if ('true' !== e.currentTarget.getAttribute('aria-disabled')) deplacer(chemin, parent, { pas }); },
        }, texte);
        const jeu = 'etape' === type;
        const [avant, apres] = [bouton('adm-avant', jeu ? 'Avancer' : 'Monter', -1, 'Une place plus tôt'), bouton('adm-apres', jeu ? 'Reculer' : 'Descendre', 1, 'Une place plus tard')];
        const erreur = h('p', { class: 'adm-erreur', role: 'alert', id: 'adm-dans-erreur' });
        const choixDuLieu = 'exposition' === type ? null : h('select', { class: 'form-select', id: 'adm-dans', 'aria-describedby': 'adm-dans-erreur' });
        let attente = 0;
        let auClavier = false;
        const envoi = async () => {
            clearTimeout(attente);
            attente = 0;
            const vers = choixDuLieu.value;
            if (vers === parent) return;
            erreur.textContent = '';
            const reponse = await deplacer(chemin, vers, { avant: null });
            if (!reponse.ok) { choixDuLieu.value = parent; erreur.textContent = reponse.error; }
        };
        choixDuLieu?.addEventListener('keydown', () => { auClavier = true; });
        choixDuLieu?.addEventListener('pointerdown', () => { auClavier = false; });
        // Aux flèches, la liste change à chaque ligne : on attend que le choix soit fait
        choixDuLieu?.addEventListener('change', () => { clearTimeout(attente); if (auClavier) attente = setTimeout(envoi, 900); else envoi(); });
        choixDuLieu?.addEventListener('blur', () => { if (attente) envoi(); });

        const option = (valeur, texte, bloquee = false) => h('option', { value: valeur, disabled: bloquee }, texte);
        function options({ parcours }) {
            if (!jeu) {
                return [AUCUNE === parent && option(AUCUNE, 'Aucune'), ...arbre.expositions.map((e) => {
                    const autre = e.id !== parent;
                    const deja = autre && e.parcours.some((p) => p.id === id);
                    return option(e.id, e.libelle + (deja ? ' (déjà dedans)' : autre && e.pleine ? ' (pleine)' : ''), deja || (autre && e.pleine));
                })].filter(Boolean);
            }
            // Un parcours partagé n'est proposé qu'une fois ; celui du jeu, à son adresse actuelle
            const vus = new Set([parcours.id]);
            const groupe = (base, libelle, p) => {
                const choisis = p.filter((x) => `${base}/${x.id}` === parent || (!vus.has(x.id) && vus.add(x.id)));
                return choisis.length > 0 && h('optgroup', { label: libelle }, choisis.map((x) => option(`${base}/${x.id}`, x.libelle)));
            };
            return [...arbre.expositions.map((e) => groupe(e.id, e.libelle, e.parcours)), groupe(AUCUNE, 'Dans aucune exposition', arbre.sans_exposition)].filter(Boolean);
        }
        const bloc = h('div', { class: 'adm-ranger' },
            choixDuLieu && h('div', { class: 'adm-champ' }, h('label', { class: 'form-label', for: 'adm-dans' }, jeu ? 'Dans le parcours' : 'Dans l’exposition'), choixDuLieu, erreur),
            h('div', { class: 'adm-paire', hidden: !ordonnable(chemin) }, avant, apres));
        return {
            bloc,
            maj: (t) => {
                const freres = liste(arbre, parent);
                const rang = freres.indexOf(t.objet);
                avant.setAttribute('aria-disabled', rang <= 0 ? 'true' : 'false');
                apres.setAttribute('aria-disabled', rang >= freres.length - 1 ? 'true' : 'false');
                if (!choixDuLieu || attente) return;
                const neuves = options(t);
                const avantMaj = choixDuLieu.value;
                if (neuves.length !== choixDuLieu.children.length || neuves.some((o, i) => !o.isEqualNode(choixDuLieu.children[i]))) choixDuLieu.replaceChildren(...neuves);
                if (avantMaj !== parent || choixDuLieu.value !== parent) choixDuLieu.value = parent;
            },
        };
    }

    /** Ce que la suppression emporte, d'après le serveur, en phrases. */
    function lignesDuBilan(b) {
        const noms = (elements, cle = 'libelle') => elements.map((x) => `« ${x[cle]} »`).join(', ');
        const ailleurs = ({ expositions, expositions_masquees: n }) => [expositions.length && noms(expositions), n && compter(n, 'exposition d’un autre organisateur', 'expositions d’un autre organisateur')].filter(Boolean).join(' et ');
        const pages = b.ecrans.filter((e) => 'page_exposition' === e.effet);
        const partis = b.ecrans.filter((e) => 'supprime' === e.effet);
        return [
            b.parcours_supprimes?.length > 0 && `${compter(b.parcours_supprimes.length, 'parcours supprimé', 'parcours supprimés')} : ${noms(b.parcours_supprimes)}.`,
            'etape' !== b.type && b.jeux.length > 0 && `${compter(b.jeux.length, 'jeu retiré, avec ses réglages', 'jeux retirés, avec leurs réglages')} : ${noms(b.jeux, 'titre')}.`,
            'etape' === b.type && `Le jeu quitte le parcours « ${b.parcours.libelle} », et ses réglages ici sont perdus.`,
            'etape' === b.type && b.parcours.expositions.length + b.parcours.expositions_masquees > 1 && `Ce parcours est dans plusieurs expositions : ${ailleurs(b.parcours)}.`,
            ...(b.parcours_gardes ?? []).map((p) => `Le parcours « ${p.libelle} » est gardé : il est aussi dans ${ailleurs(p)}.`),
            b.rendez_vous.length > 0 && `${compter(b.rendez_vous.length, 'rendez-vous supprimé', 'rendez-vous supprimés')} : ${noms(b.rendez_vous, 'titre')}.`,
            partis.length > 0 && `${compter(partis.length, 'écran du musée supprimé', 'écrans du musée supprimés')} : ${noms(partis, 'nom')}.`,
            pages.length > 0 && `${compter(pages.length, 'écran du musée ouvrira', 'écrans du musée ouvriront')} la page de l’exposition : ${noms(pages, 'nom')}.`,
            b.ecrans_masques > 0 && `${compter(b.ecrans_masques, 'écran', 'écrans')} d’un autre organisateur ${b.ecrans_masques > 1 ? 'ouvriront' : 'ouvrira'} la page de l’exposition.`,
            'etape' === b.type ? 'Le jeu reste dans le catalogue. Les scores des visiteurs sont gardés.'
                : b.jeux.length > 0 ? 'Les jeux restent dans le catalogue. Les scores des visiteurs sont gardés.' : !b.parcours_gardes?.length && 'Rien d’autre ne part avec.',
        ].filter(Boolean).map((texte) => h('li', {}, insecable(texte)));
    }

    /** Le bilan du serveur, puis la confirmation. */
    function panneauSupprimer(chemin, t) {
        const { bloc, titrer } = entete({ exposition: 'Supprimer l’exposition', parcours: 'Supprimer le parcours', etape: 'Retirer le jeu' }[t.type]);
        const corps = h('div', { class: 'adm-bilan', 'aria-live': 'polite' });
        titrer(nomDe(t));
        panneau.replaceChildren(bloc, corps);
        let connu = null; // l'arbre d'après lequel le bilan est montré
        const ouvert = () => corps.isConnected && choix === chemin;

        async function lire() {
            solder(); // le bilan compterait encore l'élément caché
            connu = null;
            corps.replaceChildren(h('p', {}, 'Un instant…'));
            const reponse = await enFile(async () => {
                const ici = trouver(arbre, chemin);
                const r = ici ? await envoyer(adresseDuBilan(ici)) : { ok: false, error: DISPARU };
                recevoir(r.arbre);
                return r;
            });
            if (!ouvert()) return;
            connu = serveur;
            if (!reponse.ok) {
                corps.replaceChildren(h('p', { class: 'adm-erreur' }, reponse.error), h('button', { type: 'button', class: 'btn btn-outline-secondary', click: lire }, 'Réessayer'));
                if (reponse.arbre) { dessiner(); if (!ouvert()) dire(reponse.error); }
                return;
            }
            montrerBilan(reponse.bilan);
        }

        function montrerBilan(b) {
            const confirmer = async (portee) => {
                if (enCours) await file;
                if (!ouvert()) return;
                if (connu !== serveur) { lire(); return; } // changé entre-temps : le nouveau bilan d'abord
                mettreEnSursis(chemin, b, portee);
            };
            const bouton = (texte, portee, fort = true) => h('button', { type: 'button', class: `btn ${fort ? 'btn-danger' : 'btn-outline-danger'}`, click: () => confirmer(portee) }, texte);
            const garder = h('button', { type: 'button', class: 'btn btn-outline-secondary', click: () => choisir(chemin) }, 'Garder');
            const lignes = h('ul', {}, lignesDuBilan(b));
            if ('parcours' === b.type && b.partage) {
                corps.replaceChildren(
                    h('p', {}, `Ce parcours est aussi dans ${[...b.expositions.map((e) => `« ${e.libelle} »`), b.expositions_masquees && compter(b.expositions_masquees, 'exposition d’un autre organisateur', 'expositions d’un autre organisateur')].filter(Boolean).join(', ')}.`),
                    bouton('Retirer de cette exposition seulement', 'exposition', false),
                    ...(b.partout_permis ? [h('p', {}, 'Le supprimer partout emporte aussi :'), lignes, bouton('Supprimer partout', 'partout')] : []), garder);
                return;
            }
            corps.replaceChildren(lignes, bouton({ exposition: 'Supprimer l’exposition', parcours: 'Supprimer le parcours', etape: 'Retirer le jeu' }[b.type], ''), garder);
        }
        lire();
        return { maj: () => { titrer(nomDe(trouver(arbre, chemin))); if (connu && connu !== serveur) lire(); } };
    }

    function panneauCatalogue(chemin, t) {
        const { bloc, titrer } = entete('Ajouter un jeu dans');
        const erreur = h('p', { class: 'adm-erreur', role: 'alert' });
        const poses = tousLesParcours(arbre).flatMap((p) => p.etapes).map((e) => e.interactif.id);
        const boutons = catalogue.map((jeu) => {
            const n = poses.filter((id) => id === jeu.id).length;
            return h('button', { type: 'button', click: () => poser(jeu) }, h('span', {}, jeu.libelle), h('small', {}, n ? `placé ${n} fois` : 'jamais placé'));
        });
        async function poser(jeu) {
            boutons.forEach((b) => { b.disabled = true; }); // un double clic ne pose qu'un jeu
            erreur.textContent = '';
            const reponse = await agir(() => {
                const ici = trouver(arbre, chemin);
                return ici && [`/parcours/${ici.objet.id}/etape`, { interactif: jeu.id, place: ici.objet.place }];
            }, `« ${jeu.libelle} » ajouté`, ({ element }) => () => retirer(`${chemin}/${element.id}`));
            boutons.forEach((b) => { b.disabled = false; });
            const ouvert = bloc.isConnected && choix === chemin;
            dessiner();
            if (!reponse.ok) { if (ouvert) erreur.textContent = reponse.error; else dire(reponse.error); } else if (ouvert) choisir(`${chemin}/${reponse.element.id}`);
        }
        titrer(nomDe(t));
        panneau.replaceChildren(bloc, erreur, h('div', { class: 'adm-catalogue' }, boutons.length ? boutons : h('p', {}, 'Le catalogue est vide.')));
        return { maj: () => titrer(nomDe(trouver(arbre, chemin))) };
    }

    // --- Page -----------------------------------------------------------------------------------------------------

    /** Élément désigné par l'adresse (recherche rapide, retour des réglages d'un jeu) : déplié, ouvert, à l'écran. */
    function ouvrirAdresse() {
        const chemin = window.location.hash.slice(1);
        if (!arbre || !chemin || chemin === choix || !trouver(arbre, chemin)) return;
        if (replies.delete(chemin.split('/')[0])) dessiner();
        choisir(chemin);
        [...zone.querySelectorAll('[data-chemin]')].find((e) => e.dataset.chemin === chemin)?.scrollIntoView?.({ block: 'center' });
    }

    nouvelle.addEventListener('click', creerExposition);
    nouvelle.dataset.cle = 'plus:';
    replier.addEventListener('click', () => {
        replies = new Set(arbre.expositions.every((e) => replies.has(e.id)) ? [] : arbre.expositions.map((e) => e.id));
        dessiner();
    });
    voile.addEventListener('click', fermer);
    etroit?.addEventListener('change', recouvrir);
    document.addEventListener('keydown', (e) => {
        if ('Escape' === e.key && choix && !e.defaultPrevented && !document.querySelector('dialog[open], .modal.show')) fermer();
    });
    document.addEventListener('keydown', (e) => {
        if ('z' !== e.key?.toLowerCase() || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !defaire) return;
        if (e.target.closest?.('input, textarea, [contenteditable]') || document.querySelector('dialog[open], .modal.show')) return;
        e.preventDefault();
        annuler();
    });
    document.addEventListener('pointerdown', () => { appuye = true; }, true);
    ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, () => {
        appuye = false;
        if (aRedessiner) setTimeout(() => { if (aRedessiner) dessiner(); });
    }, true));
    // Lien suivi pendant un enregistrement : la page suivante doit le montrer. Refusé : on reste, avec le message.
    document.addEventListener('click', async (e) => {
        const suivi = e.target.closest?.('a[href]');
        if (suivi && !suivi.target && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.defaultPrevented) solder();
        if (!enCours || !suivi || suivi.target || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
        e.preventDefault();
        let reponse;
        while (enCours) reponse = await file;
        if (reponse.ok) window.location.assign(suivi.href);
    });
    window.addEventListener('hashchange', ouvrirAdresse);
    window.addEventListener('pageshow', (e) => { if (e.persisted) { supprimes = []; charger(); } }); // retour arrière : l'arbre a pu changer
    // Page quittée pendant le délai : la suppression part tout de suite, sans attendre de réponse
    window.addEventListener('pagehide', () => {
        if (!enSursis) return;
        envoyer(...enSursis.demande);
        enSursis = null;
        taire();
    });
    window.addEventListener('beforeunload', (e) => { if (enAttente > 0) e.preventDefault(); });

    return charger();
}
