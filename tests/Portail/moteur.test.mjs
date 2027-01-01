// Moteur du chemin animé du portail (#599), avec une page simulée : quand il dessine, quand il se tait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cadrerPartie, projeter } from '../../assets/portail/chemin/camera.js';
import { tracerCarrefour } from '../../assets/portail/chemin/carrefour.js';
import { Chemin } from '../../assets/portail/chemin/chemin.js';
import { ATTENTE_MAX } from '../../assets/portail/chemin/images.js';

/** Page simulée : images demandées à la main, défilement et préférences réglables. */
function page({ reduit = false, largeur = 390, hauteur = 844 } = {}) {
    const images = new Map();
    let numero = 0;
    const appels = {};
    const ctx = new Proxy({ fillStyle: '', globalAlpha: 1 }, {
        get: (o, cle) => o[cle] ?? ((...args) => {
            (appels[cle] ??= []).push(args);
            if (cle === 'measureText') return { width: args[0].length * 7 };
            return String(cle).startsWith('create') ? { addColorStop() {} } : undefined;
        }),
    });
    const demandees = new Map();
    const preference = Object.assign(new EventTarget(), { matches: reduit });
    const fenetre = Object.assign(new EventTarget(), {
        scrollY: 0,
        devicePixelRatio: 2,
        matchMedia: () => preference,
        scrollTo({ top, behavior }) { fenetre.dernier = { top, behavior }; fenetre.scrollY = top; },
    });
    const observateur = { actif: false, prevenir: null };
    Object.assign(globalThis, {
        window: fenetre,
        document: Object.assign(new EventTarget(), {
            hidden: false,
            documentElement: new EventTarget(),
            createElement: () => ({ getContext: () => ctx }),
        }),
        Image: class {
            set src(adresse) { demandees.set(adresse, this); }
            decode() { return Promise.resolve(); }
        },
        getComputedStyle: () => ({ color: 'rgb(1, 2, 3)', getPropertyValue: () => '#5cc2b5' }),
        ResizeObserver: class {
            constructor(action) { observateur.prevenir = action; }
            observe() { observateur.actif = true; }
            disconnect() { observateur.actif = false; }
        },
        requestAnimationFrame: (action) => { images.set(++numero, action); return numero; },
        cancelAnimationFrame: (n) => images.delete(n),
    });
    const toile = Object.assign(new EventTarget(), {
        style: {}, clientWidth: largeur, clientHeight: hauteur, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0 }),
    });
    let heure = 0;
    return {
        toile, fenetre, preference, images, observateur, appels, demandees,
        espace: { style: {} },
        /** Une image demandée au réseau arrive (ou échoue). */
        async arriver(adresse, { largeur: naturalWidth = 400, hauteur: naturalHeight = 300, echec = false } = {}) {
            const image = Object.assign(demandees.get(adresse), { naturalWidth, naturalHeight });
            if (echec) image.onerror(); else image.onload();
            await new Promise((suite) => { setImmediate(suite); });
        },
        souris(type, x, y, cible = fenetre) { cible.dispatchEvent(Object.assign(new Event(type), { pointerType: 'mouse', clientX: x, clientY: y })); },
        /** Joue les images demandées, `n` fois ; rend le nombre d'images vraiment dessinées. */
        jouer(n = 1, duree = 16) {
            let jouees = 0;
            for (let i = 0; i < n; i++) {
                heure += duree;
                for (const [cle, action] of [...images]) { images.delete(cle); action(heure); jouees++; }
            }
            return jouees;
        },
        defiler(px) { fenetre.scrollY = px; fenetre.dispatchEvent(new Event('scroll')); },
        cacher(oui) { document.hidden = oui; document.dispatchEvent(new Event('visibilitychange')); },
    };
}
const TROIS = [{ couleur: '#e9a05a' }, {}, { couleur: null }];

test('le défilement de la page fait avancer la caméra, sans saut', () => {
    const p = page();
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: TROIS, espace: p.espace, auDessin: (e) => etats.push(e.avancee) });
    assert.equal(p.espace.style.height, `${chemin.plan.hauteurPage}px`);
    assert.equal(p.toile.width, 780);
    p.jouer(2);
    p.defiler(chemin.plan.pas);
    p.jouer(1);
    assert.ok(etats.at(-1) > 0 && etats.at(-1) < 0.5);
    p.jouer(200);
    assert.equal(etats.at(-1), 1);
});

test('mouvement réduit : une image par geste, puis plus rien ; le même contenu, à la bonne place', () => {
    const p = page({ reduit: true });
    let dernier;
    const chemin = new Chemin(p.toile, { scenes: TROIS, auDessin: (e) => { dernier = e; } });
    p.jouer(5);
    assert.equal(p.images.size, 0, 'aucune image en attente');
    p.defiler(2 * chemin.plan.pas);
    assert.equal(p.jouer(5), 1);
    assert.equal(dernier.avancee, 2);
    assert.equal(dernier.plan.scenes.length, 3);
    assert.equal(chemin.temps, 0);
    chemin.allerA(1);
    assert.equal(p.fenetre.dernier.behavior, 'instant');
});

test('mouvement réduit demandé ou levé pendant la visite : suivi aussitôt', () => {
    const p = page();
    new Chemin(p.toile, { scenes: TROIS });
    p.jouer(3);
    assert.equal(p.images.size, 1);
    p.preference.matches = true;
    p.jouer(2);
    assert.equal(p.images.size, 0);
    p.preference.matches = false;
    p.preference.dispatchEvent(new Event('change'));
    p.jouer(3);
    assert.equal(p.images.size, 1);
});

test('onglet caché : rien ne tourne, puis le dessin reprend', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.jouer(3);
    p.cacher(true);
    assert.equal(p.images.size, 0);
    p.defiler(500);
    p.observateur.prevenir();
    assert.equal(p.images.size, 0);
    p.cacher(false);
    assert.equal(p.jouer(3), 3);
    assert.ok(chemin.avancee > 0);
});

test('toile recouverte par une fenêtre : rien n\'est dessiné dessous, puis le visiteur est tout de suite à sa place', () => {
    const p = page();
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: TROIS, auDessin: (e) => etats.push(e.avancee) });
    p.jouer(3);
    chemin.couvrir(true);
    assert.equal(p.images.size, 0);
    p.defiler(2 * chemin.plan.pas);
    p.cacher(true);
    p.cacher(false);
    chemin.demander();
    assert.equal(p.images.size, 0, 'ni défilement, ni onglet, ni demande de la page ne le relancent');
    chemin.couvrir(false);
    assert.equal(etats.at(-1), 2, 'sans traverser le chemin');
    assert.equal(p.jouer(3), 3);
    chemin.arreter();
    chemin.couvrir(false);
    assert.equal(p.images.size, 0, 'page quittée : sans effet');
});

test('taille changée (téléphone tourné) : le visiteur reste devant la même scène', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.defiler(chemin.plan.pas);
    p.jouer(200);
    const avant = chemin.plan.pas;
    Object.assign(p.toile, { clientWidth: 1440, clientHeight: 900 });
    p.observateur.prevenir();
    assert.notEqual(chemin.plan.pas, avant);
    assert.equal(p.fenetre.dernier.top, chemin.plan.pas);
    assert.equal(chemin.cible, 1);
    // Toile cachée : le plan reste celui d'avant
    Object.assign(p.toile, { clientWidth: 0, clientHeight: 0 });
    p.observateur.prevenir();
    assert.equal(chemin.cadre.largeur, 1440);
});

test('rebond au bout de la page, chemin vide : jamais hors du chemin', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.defiler(-80);
    assert.equal(chemin.cible, 0);
    p.defiler(1e6);
    assert.equal(chemin.cible, chemin.plan.fin);
    const vide = new Chemin(p.toile, { scenes: [] });
    p.jouer(3);
    assert.equal(vide.avancee, 0);
});

const COMPOSEE = { sol: { image: '/sol.jpg', cadrage: null }, forme: 'plat', couleur: null, objets: [{ image: '/a.webp', taille: 1, animation: 'flotte' }, { image: '/b.webp' }] };

test('scène : son anneau se trace pendant le chargement, puis elle s’ouvre et le reste', async () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [COMPOSEE, {}, {}, { sol: { image: '/loin.jpg' } }] });
    const [etat, voisine] = chemin.etats;
    p.jouer(30);
    assert.deepEqual([...p.demandees.keys()], ['/sol.jpg', '/a.webp', '/b.webp'], 'les images lointaines attendent');
    assert.deepEqual([etat.vue, etat.ouverture, etat.trace], [true, 0, 0]);
    assert.equal(voisine.vue, false);
    await p.arriver('/sol.jpg');
    p.jouer(60);
    assert.ok(Math.abs(etat.trace - 1 / 3) < 1e-9, 'l’anneau montre la part arrivée');
    await p.arriver('/a.webp');
    await p.arriver('/b.webp');
    p.jouer(120);
    assert.equal(etat.ouverture, 1);
    assert.deepEqual(chemin.contenus[0].objets.map((o) => o.rang), [1, 0], 'du fond vers l’avant');
    p.defiler(3 * chemin.plan.pas);
    p.jouer(200);
    assert.ok(p.demandees.has('/loin.jpg'));
    assert.equal(etat.ouverture, 1);
    assert.equal(chemin.etats[1].ouverture, 1, 'ouverte au passage');
    chemin.arreter();
});

test('scène : images déjà là, elle s’ouvre à la première image, sans anneau de chargement', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [{}] });
    p.jouer(2);
    assert.ok(chemin.etats[0].ouverture > 0);
    assert.equal(chemin.etats[0].trace, 0);
    assert.equal(chemin.contenus[0].neutre, true);
});

test('scène : une image absente ne bloque rien ; en retard, elle est ajoutée ; sans aucune, la scène est neutre', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [COMPOSEE] });
    p.jouer(2);
    await p.arriver('/sol.jpg', { echec: true });
    await p.arriver('/a.webp', { largeur: 0 });
    p.jouer(100);
    assert.equal(chemin.etats[0].ouverture, 0);
    t.mock.timers.tick(ATTENTE_MAX);
    p.jouer(100);
    assert.equal(chemin.etats[0].ouverture, 1);
    assert.equal(chemin.contenus[0].neutre, true);
    await p.arriver('/b.webp');
    p.jouer(1);
    assert.deepEqual([chemin.contenus[0].neutre, chemin.contenus[0].objets.length], [false, 1]);
    chemin.arreter();
});

test('scène : mouvement réduit, elle s’ouvre d’un coup dès que ses images sont là, puis plus rien ne bouge', async () => {
    const p = page({ reduit: true });
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: [COMPOSEE], auDessin: (e) => etats.push(e.etats[0].ouverture) });
    p.jouer(5);
    assert.equal(p.images.size, 0);
    for (const adresse of ['/sol.jpg', '/a.webp', '/b.webp']) await p.arriver(adresse);
    p.jouer(5);
    assert.equal(etats.at(-1), 1);
    assert.equal(p.images.size, 0);
    assert.equal(chemin.contenus[0].objets.length, 2, 'même contenu');
    assert.deepEqual(chemin.ondes, []);
});

test('scène : dessin préparé une seule fois, refait à la nouvelle taille, libéré quand elle est loin', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: Array.from({ length: 7 }, () => ({})) });
    p.jouer(5);
    const contenu = chemin.contenus[0];
    p.jouer(50);
    assert.equal(chemin.contenus[0], contenu);
    Object.assign(p.toile, { clientWidth: 844, clientHeight: 390 });
    p.observateur.prevenir();
    assert.ok(chemin.contenus[0] && chemin.contenus[0] !== contenu, 'prêt dès l’image qui suit la rotation');
    p.defiler(6 * chemin.plan.pas);
    p.jouer(200);
    assert.equal(chemin.contenus[0], null);
    p.defiler(0);
    p.jouer(200);
    assert.ok(chemin.contenus[0]);
});

test('scène touchée ou survolée : la bonne, même en mouvement réduit ; à côté, rien', () => {
    for (const reduit of [false, true]) {
        const p = page({ reduit });
        const touchees = [];
        const chemin = new Chemin(p.toile, { scenes: TROIS, auToucher: (rang) => touchees.push(rang) });
        p.jouer(100);
        const { x, z } = chemin.plan.scenes[0];
        const centre = projeter(chemin.vue, x, 0, z);
        p.souris('click', centre.x, centre.y, p.toile);
        p.souris('click', 5, centre.y, p.toile);
        assert.deepEqual(touchees, [0]);
        p.souris('pointermove', centre.x, centre.y);
        p.jouer(60);
        assert.equal(chemin.etats[0].survol, 1);
        assert.equal(p.toile.style.cursor, 'pointer');
        p.souris('pointermove', 5, centre.y);
        p.jouer(60);
        assert.equal(chemin.etats[0].survol, 0);
        assert.equal(p.toile.style.cursor, '');
        chemin.designer(1);
        p.jouer(60);
        assert.equal(chemin.etats[1].survol, 1, 'mise en valeur depuis un lien de la page');
    }
});

test('appareil qui peine : toile moins fine ; écran limité à 30 images par seconde : finesse rendue', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.jouer(100);
    assert.equal(p.toile.width, 780);
    p.jouer(50, 40);
    assert.equal(p.toile.width, 585);
    p.jouer(100, 16);
    assert.equal(p.toile.width, 585);
    p.jouer(150, 33);
    assert.equal(p.toile.width, 585, 'la seconde baisse, sans effet, est annulée');
    assert.equal(chemin.finesse.valeur, 0.75);
});

test('arrêt : plus d’image, plus d’écoute ; et sans canvas, aucune erreur', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.jouer(2);
    chemin.arreter();
    p.defiler(300);
    p.cacher(false);
    chemin.mesurer();
    chemin.arreter();
    assert.equal(p.images.size, 0);
    assert.equal(p.observateur.actif, false);
    const sans = new Chemin(Object.assign(new EventTarget(), { getContext: () => null }), { scenes: TROIS });
    sans.mesurer();
    sans.allerA(1);
    sans.arreter();
});

test('retour sur la page : le chemin reprend là où il était, sans passer par le début', () => {
    const p = page();
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: TROIS, depart: 1.4, auDessin: (e) => etats.push(e.avancee) });
    p.jouer(3);
    assert.ok(etats.every((avancee) => Math.abs(avancee - 1.4) < 1e-9));
    assert.equal(p.fenetre.dernier.behavior, 'instant');
    assert.deepEqual(chemin.etats.map((etat) => etat.vue), [true, true, true], 'dépassées, ou assez proches');
    // Moins d'expositions qu'à la visite précédente : la dernière
    const q = page();
    assert.equal(new Chemin(q.toile, { scenes: TROIS, depart: 9 }).avancee, 2.12);
});

test('retour sur la page : les scènes déjà dépassées sont ouvertes, celles de devant attendent le visiteur', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [{}, {}, {}, {}, {}], depart: 2 });
    p.jouer(200);
    assert.deepEqual(chemin.etats.map((etat) => etat.ouverture), [1, 1, 1, 0, 0]);
});

test('halte : touchée sur la toile une fois apparue, elle l\'emporte sur le reste ; ouverte, une onde part', () => {
    const p = page();
    const touches = [];
    const haltes = [{ v: 0.5, ouverte: false }];
    const chemin = new Chemin(p.toile, { scenes: TROIS, haltes, auToucher: () => touches.push('scene'), auToucherHalte: (rang) => touches.push(rang) });
    p.jouer(5);
    p.defiler(chemin.plan.pas / 2);
    p.jouer(200);
    const [halte] = chemin.plan.haltes;
    const { x, y } = projeter(chemin.vue, halte.x, 0, halte.z);
    p.souris('click', x, y, p.toile);
    assert.deepEqual(touches, [0]);
    p.souris('pointermove', x, y);
    p.jouer(1);
    assert.equal(p.toile.style.cursor, 'pointer');
    assert.equal(chemin.ondes.length, 0);
    haltes[0].ouverte = true;
    p.jouer(5);
    assert.equal(chemin.ondes.length, 1, 'une seule onde');
    p.jouer(100);
    assert.equal(chemin.etatsHaltes[0].levee, 1);
});

test('joueur connecté : son jeton est dessiné sur le chemin, pas sous une scène', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    chemin.joueur = { jeton: 'joueur' };
    const dessine = () => (p.appels.drawImage ?? []).some(([image]) => image === chemin.joueur);
    p.jouer(3);
    assert.equal(dessine(), false);
    p.defiler(chemin.plan.pas / 2);
    p.jouer(100);
    assert.equal(dessine(), true);
});

test('visiteurs présents : pions et pseudos autour d\'une scène ouverte ; un avatar pas encore prêt n\'arrête rien', () => {
    const p = page();
    const jeton = { jeton: 'jade' };
    const scenes = [{ presents: { autres: 2, visibles: [{ nom: 'Jade', jeton }, { nom: 'Malo', jeton: null }] } }, {}];
    new Chemin(p.toile, { scenes });
    p.jouer(200);
    assert.ok(p.appels.drawImage.some(([image]) => image === jeton));
    assert.deepEqual([...new Set(p.appels.fillText.map(([texte]) => texte))], ['Jade']);
});

test('téléphone tourné : le navigateur déplace d\'abord le défilement, le visiteur garde pourtant sa place', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: TROIS });
    p.defiler(chemin.plan.pas);
    p.jouer(200);
    Object.assign(p.toile, { clientWidth: 844, clientHeight: 390 });
    p.fenetre.scrollY *= 0.9;
    p.fenetre.dispatchEvent(new Event('resize'));
    p.fenetre.dispatchEvent(new Event('scroll'));
    p.jouer(3);
    p.observateur.prevenir();
    p.jouer(200);
    assert.ok(Math.abs(chemin.avancee - 1) < 0.01, String(chemin.avancee));
});

test('carrefour : on va devant un jeu, une ligne s\'allume quand tous ses jeux sont explorés, le départ n\'ouvre rien', () => {
    const p = page({ largeur: 1440, hauteur: 900, reduit: true });
    const parcours = [{ jeux: 2, nomme: true }, { jeux: 1, nomme: true }, { jeux: 0, nomme: true }];
    const scenes = [{ inerte: true }, { progression: ['termine'] }, { progression: ['en_cours'] }, { progression: ['termine'] }];
    const touchees = [];
    const chemin = new Chemin(p.toile, { scenes, tracer: (n, cadre, options) => tracerCarrefour(parcours, cadre, options), auToucher: (rang) => touchees.push(rang) });
    p.jouer(3);
    const toucher = (rang) => {
        const { x, z } = chemin.plan.scenes[rang];
        const centre = projeter(chemin.vue, x, 0, z);
        p.souris('click', centre.x, centre.y, p.toile);
    };
    toucher(0);
    chemin.allerAScene(3);
    p.defiler(p.fenetre.dernier.top);
    p.jouer(3);
    assert.ok(Math.abs(chemin.avancee - chemin.plan.scenes[3].v) < 1e-9);
    toucher(3);
    assert.deepEqual(touchees, [3]);

    const exploree = () => chemin.plan.lignes.map((ligne) => chemin.exploree(ligne));
    assert.deepEqual(exploree(), [false, true, false], 'un parcours sans jeu n\'est pas exploré');
    scenes[2].progression = ['termine'];
    assert.deepEqual(exploree(), [true, true, false]);
});

test('carrefour : le jeton du joueur avance sur sa ligne', () => {
    const places = [0, 1].map((ligne) => {
        const p = page({ largeur: 1440, hauteur: 900, reduit: true });
        const parcours = [{ jeux: 1, nomme: true }, { jeux: 1, nomme: true }];
        const chemin = new Chemin(p.toile, { scenes: [{}, {}, {}], tracer: (n, cadre, options) => tracerCarrefour(parcours, cadre, options) });
        chemin.joueur = { jeton: 'joueur' };
        chemin.ligneDuJoueur = ligne;
        chemin.allerA(chemin.plan.lignes[ligne].nom.v);
        p.jouer(3);
        const dessins = p.appels.drawImage.filter(([image]) => image === chemin.joueur);
        return dessins.at(-1)[1];
    });
    assert.ok(places[0] < 720 - 100 && places[1] > 720 - 20, `à gauche puis à droite : ${places}`);
});

test('carrefour au téléphone : le jeton du joueur suit la ligne en cours, au centre, puis celle d\'après', () => {
    const p = page({ largeur: 390, hauteur: 844, reduit: true });
    const parcours = [{ jeux: 1, nomme: true }, { jeux: 1, nomme: true }];
    const chemin = new Chemin(p.toile, { scenes: [{}, {}, {}], tracer: (n, cadre, options) => tracerCarrefour(parcours, cadre, options) });
    chemin.joueur = { jeton: 'joueur' };
    for (const ligne of chemin.plan.lignes) {
        p.defiler(ligne.nom.v * chemin.plan.pas);
        const avant = p.appels.drawImage?.length ?? 0;
        p.jouer(3);
        const jetons = (p.appels.drawImage ?? []).slice(avant).filter(([image]) => image === chemin.joueur);
        assert.equal(jetons.length > 0, true, 'le jeton est dessiné');
        const [, x, , largeur] = jetons.at(-1);
        assert.ok(Math.abs(x + largeur / 2 - 195) < 2, `au centre : ${x + largeur / 2}`);
    }
});

test('médaille gagnée : elle attend que la scène soit ouverte et son image là, puis tombe et lance une onde', async () => {
    const p = page();
    const scenes = [{}, {}];
    const chemin = new Chemin(p.toile, { scenes });
    chemin.recompenser(0, ['medaille.png']);
    p.jouer(3);
    assert.equal(chemin.recompense.age, 0, 'scène encore fermée');
    p.jouer(100);
    await p.arriver('medaille.png');
    chemin.ondes = [];
    p.jouer(30);
    const tombe = chemin.recompense.age;
    assert.ok(tombe > 0);
    p.jouer(40);
    assert.equal(chemin.ondes.length, 1, 'une seule onde');
    assert.ok((p.appels.drawImage ?? []).some(([image]) => image === p.demandees.get('medaille.png')), 'son image est dessinée');
    chemin.recompenser(-1);
    assert.equal(chemin.recompense, null);
});

test('médaille gagnée, image qui n\'arrive pas : elle tombe quand même', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [{}] });
    chemin.recompenser(0, ['lente.png']);
    p.jouer(300);
    assert.ok(chemin.recompense.age > 1);
    chemin.arreter();
});

test('médaille gagnée en mouvement réduit : posée tout de suite, sans onde, et le dessin se tait', () => {
    const p = page({ reduit: true });
    const chemin = new Chemin(p.toile, { scenes: [{}] });
    p.jouer(3);
    chemin.recompenser(0, [null]);
    p.jouer(3);
    assert.equal(chemin.recompense.age, Infinity);
    assert.deepEqual(chemin.ondes, []);
    assert.equal(p.images.size, 0);
});

test('aperçu : une scène remplacée reste ouverte, avec ses nouvelles images et sa nouvelle couleur ; elle peut se rejouer', async () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [{ couleur: '#112233', objets: [{ image: 'a' }] }] });
    p.jouer(1);
    await p.arriver('a');
    p.jouer(100);
    assert.equal(chemin.etats[0].ouverture, 1);
    assert.ok(chemin.placeDObjet(0, 0).largeur > 0);
    assert.equal(chemin.placeDObjet(0, 1), null);

    chemin.changerScene(0, { couleur: '#445566', objets: [{ image: null }, { image: 'b' }, { image: 'a' }] });
    p.jouer(1);
    assert.equal(chemin.etats[0].ouverture, 1);
    assert.deepEqual(chemin.teintes[0], [0x44, 0x55, 0x66]);
    assert.deepEqual([0, 1, 2].map((i) => chemin.placeDObjet(0, i) === null), [true, true, false], 'sans image, pas de place');
    const seul = chemin.placeDObjet(0, 2);
    await p.arriver('b');
    p.jouer(1);
    assert.ok(chemin.placeDObjet(0, 1).x < chemin.placeDObjet(0, 2).x, 'deux objets : devant à gauche, derrière à droite');
    assert.notEqual(chemin.placeDObjet(0, 2).x, seul.x);

    chemin.rejouer(0);
    p.jouer(1);
    assert.ok(chemin.etats[0].ouverture < 0.1);
    p.jouer(100);
    assert.equal(chemin.etats[0].ouverture, 1);
});

test('aperçu : le mouvement réduit se montre sans changer la préférence de l\'appareil', () => {
    const p = page();
    const chemin = new Chemin(p.toile, { scenes: [{}] });
    p.jouer(50);
    assert.ok(chemin.temps > 0);
    chemin.reduire(true);
    p.jouer(1);
    assert.deepEqual([chemin.temps, p.jouer(5)], [0, 0], 'pose de repos, puis plus rien ne bouge');
    chemin.reduire(false);
    assert.equal(p.jouer(5), 5);
});

test('aperçu : le cadre peut venir de la page', () => {
    const p = page({ largeur: 660, hauteur: 270 });
    const partie = { ecran: [1440, 900], zone: [293, 1393], haut: 450, centre: 0.66 };
    const chemin = new Chemin(p.toile, { scenes: [{}], cadreur: (l, h) => cadrerPartie(l, h, partie) });
    assert.ok(Math.abs(chemin.cadre.facteur - 0.6) < 1e-9);
    assert.ok(chemin.cadre.large);
});

test('chemin qui se parcourt seul : une fois, en tant de secondes, sans défilement ; ce qui reste à parcourir est caché', () => {
    const p = page();
    const noeuds = [[0, -1, 0], [2, 1, 0], [4, 1, -2], [6, -1, -2]];
    const points = noeuds.map(([v, x, z]) => ({ v, x, z }));
    const tracer = (nombre, cadre) => ({ scenes: [], haltes: [], lignes: [{ noeuds, points, debut: 0, fin: 6, cachee: true }], ecart: 0, fin: 6, pas: 1, hauteurPage: cadre.hauteur });
    const etats = [];
    const chemin = new Chemin(p.toile, { scenes: [], duree: 2, tracer, auDessin: (e) => etats.push(e.avancee) });
    const dessines = () => { p.appels.ellipse = []; p.jouer(); return p.appels.ellipse.length; };
    assert.equal(etats.at(-1), 0);
    assert.equal(dessines(), 1, 'le premier point seulement');
    p.jouer(62);
    assert.ok(etats.at(-1) > 2 && etats.at(-1) < 3.2, `à mi-temps : ${etats.at(-1)}`);
    assert.equal(dessines(), 2);
    p.jouer(200);
    assert.equal(etats.at(-1), 6);
    assert.equal(dessines(), 4);
    p.defiler(0);
    p.jouer(5);
    assert.equal(etats.at(-1), 6, 'ne recommence pas');
    chemin.arreter();
});

test('chemin qui se parcourt seul, mouvement réduit : déjà parcouru, puis plus rien ne bouge', () => {
    const p = page({ reduit: true });
    const noeuds = [[0, 0, 0], [3, 1, 1]];
    const tracer = (nombre, cadre) => ({ scenes: [], lignes: [{ noeuds, points: [], debut: 0, fin: 3, cachee: true }], ecart: 0, fin: 3, pas: 1, hauteurPage: cadre.hauteur });
    const etats = [];
    new Chemin(p.toile, { scenes: [], duree: 2, tracer, auDessin: (e) => etats.push(e.avancee) });
    assert.equal(etats[0], 3);
    p.jouer(2);
    assert.equal(p.jouer(5), 0);
});
