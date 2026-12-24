/*
 * Aperçu de la scène à côté de son formulaire (#604), dessiné par le moteur du portail (assets/portail/chemin/) : un écran
 * d'ordinateur et un écran de téléphone, en petit, devant la scène. Il ne connaît que les valeurs du formulaire : rien
 * n'est enregistré, et le formulaire marche sans lui.
 */
import { cadrer, cadrerPartie, projeter } from '../portail/chemin/camera.js';
import { Chemin } from '../portail/chemin/chemin.js';
import { ECART_TEXTE, largeurEtiquette } from '../portail/chemin/etiquette.js';
import { cadrerSol, nomDePlace } from '../portail/chemin/scene.js';
import { detours, pointiller, tracerChemin } from '../portail/chemin/trace.js';

/** Partie de l'écran montrée par format et par genre de scène, voir `cadrerPartie` : la scène et son texte. */
const CENTRE = 0.68;
export const PARTIES = {
    telephone: {
        exposition: { ecran: [390, 844], zone: [0, 390], haut: 250, centre: CENTRE },
        jeu: { ecran: [390, 844], zone: [0, 390], haut: 200, centre: CENTRE },
    },
    ordinateur: {
        exposition: { ecran: [1440, 900], zone: [293, 1393], haut: 450, centre: CENTRE },
        jeu: { ecran: [1440, 900], zone: [460, 1260], haut: 327, centre: CENTRE },
    },
};

/** Une scène seule, sur un chemin qui vient de plus loin et qui continue. */
export function tracerApercu(nombre, cadre, options) {
    const plan = tracerChemin(nombre, cadre, options);
    const { x } = plan.scenes[0];
    const [avant, ici, apres] = [[-1, -x], [0, x], [1, -x]];
    const max = cadre.demi - 0.35;
    const noeuds = [avant, ...detours(avant, ici, 2, max), ici, ...detours(ici, apres, 0, max), apres];
    return { ...plan, fin: 0, lignes: [{ noeuds, points: pointiller(noeuds, plan.ecart, plan.scenes), debut: -1, fin: 1 }] };
}

/**
 * Cadrage du sol d'après les curseurs, aux proportions que le portail choisit lui-même : le même calcul que `App\Portail\SaisieDeScene::cadrage()`, qui l'enregistre
 * (mêmes cas d'essai : tests/Portail/cadrages.json).
 * @param {{zoom: number, x: number, y: number}} curseurs
 * @param {number} largeur - de l'image, px
 * @param {number} hauteur - de l'image, px
 * @returns {{x: number, y: number, largeur: number, hauteur: number}|null} null : le portail prend le sien
 */
export function cadrageDe({ zoom, x, y }, largeur, hauteur) {
    if (zoom === 1 && x === 50 && y === 50) return null;
    const entier = cadrerSol(largeur, hauteur);
    const cote = (partie, total) => Math.max(1, Math.round((100 * ((100 * partie) / total)) / zoom) / 100);
    const debut = (place, part) => Math.floor(place * (100 - part)) / 100;
    const [l, h] = [cote(entier.largeur, largeur), cote(entier.hauteur, hauteur)];
    return { x: debut(x, l), y: debut(y, h), largeur: l, hauteur: h };
}

/**
 * Scène que donneraient les valeurs du formulaire, au format du catalogue. Une valeur que le serveur refusera est laissée
 * de côté : l'aperçu montre le reste.
 * @param {FormData} saisie
 * @param {Object} contexte
 * @param {Object} contexte.automatique - scène que le portail choisit quand rien n'est composé
 * @param {Object|null} contexte.sol - sol enregistré `{ image, cadrage, zoom, x, y }` : curseurs non touchés, il garde son cadrage
 * @param {string} contexte.medias - début des adresses de la médiathèque
 * @param {(image: string) => [number, number]|null} contexte.taille - côtés d'une image ; null : pas encore connus
 */
export function sceneSaisie(saisie, { automatique, sol, medias, taille }) {
    if (saisie.get('scene[mode]') !== 'composee') return automatique;
    const image = (nom) => {
        const adresse = String(saisie.get(nom) ?? '').trim();
        return adresse.startsWith(medias) ? adresse : null;
    };
    const objets = [];
    for (let i = 0; saisie.has(`scene[objets][${i}][image]`); i++) {
        const champ = (nom) => `scene[objets][${i}][${nom}]`;
        objets.push({ image: image(champ('image')), taille: Number(saisie.get(champ('taille'))) || 1, animation: saisie.get(champ('animation')) });
    }
    const couleur = String(saisie.get('scene[couleur]') ?? '').trim();
    const scene = { sol: null, forme: saisie.get('scene[forme]'), couleur: /^#[0-9a-f]{6}$/i.test(couleur) ? couleur : null, objets };
    const imageDuSol = image('scene[sol][image]');
    if (!imageDuSol) return scene;
    const curseurs = Object.fromEntries(['zoom', 'x', 'y'].map((nom) => [nom, Number(saisie.get(`scene[sol][${nom}]`))]));
    const garde = sol?.image === imageDuSol && ['zoom', 'x', 'y'].every((nom) => Number(sol[nom]) === curseurs[nom]);
    const cotes = garde ? null : taille(imageDuSol);
    return { ...scene, sol: { image: imageDuSol, cadrage: garde ? sol.cadrage : cotes && cadrageDe(curseurs, ...cotes) } };
}

/** L'aperçu en mots, pour qui ne le voit pas. */
export function decrire({ sol, forme, objets = [] }) {
    const montres = objets.filter(({ image }) => image);
    const places = montres.map((_, rang) => nomDePlace(rang, montres.length));
    const parties = [
        sol ? 'une image au sol' : montres.length ? 'un sol de la couleur de l\'anneau' : 'une boussole',
        forme === 'globe' && 'sous un globe',
        montres.length && `${montres.length} objet${montres.length > 1 ? 's' : ''} (${places.join(', ')})`,
    ];
    return `Aperçu de la scène : ${parties.filter(Boolean).join(', ')}.`;
}

/** Côtés des images du sol, lus une fois chacune. Sans taille propre (SVG), une image compte comme un carré, comme au serveur. */
function lecteurDeTailles(auChargement) {
    const tailles = new Map();
    return (adresse) => {
        if (/\.svg$/i.test(adresse)) return [1, 1];
        if (!tailles.has(adresse)) {
            tailles.set(adresse, null);
            const image = new Image();
            image.onload = () => {
                tailles.set(adresse, [image.naturalWidth || 1, image.naturalHeight || 1]);
                auChargement();
            };
            image.src = adresse;
        }
        return tailles.get(adresse);
    };
}

/** Repère de l'objet en cours de réglage : son pied entouré, et son numéro. Le visiteur ne le voit pas. */
function dessinerRepere(toile, { x, y, largeur }, numero) {
    const ctx = toile.getContext('2d');
    const style = getComputedStyle(toile);
    const [clair, fond] = ['--bs-white', '--bs-primary'].map((nom) => style.getPropertyValue(nom));
    const rayon = Math.max(largeur / 2, 14);
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = clair;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(x, y, rayon, rayon * 0.32, 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fillStyle = fond;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = clair;
    ctx.font = `bold 11px ${style.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numero, x, y + 0.5);
    ctx.restore();
}

/**
 * Met l'aperçu en marche.
 * @param {HTMLElement} bloc - templates/admin/scene/_apercu.html.twig
 * @param {HTMLFormElement} formulaire
 * @returns {{montrer: () => void, viser: (rang: number) => void}|null} `montrer` : relire le formulaire ; `viser` : entourer
 *   un objet (-1 : aucun) ; null : pas d'aperçu possible, le formulaire reste seul
 */
export function preparerApercu(bloc, formulaire) {
    const { genre, medias } = bloc.dataset;
    const contexte = { automatique: JSON.parse(bloc.dataset.automatique), sol: JSON.parse(bloc.dataset.sol), medias };
    const aide = bloc.querySelector('[data-aide-apercu]');
    const reduit = bloc.querySelector('[data-reduit]');
    const rejouer = bloc.querySelector('[data-rejouer]');
    const toiles = [...bloc.querySelectorAll('canvas')];
    let [vise, montree] = [-1, ''];
    contexte.taille = lecteurDeTailles(() => montrer());

    const chemins = toiles.map((toile) => {
        const partie = PARTIES[toile.dataset.format][genre];
        const texte = toile.parentElement.querySelector('[data-texte]');
        let plan = null;
        const chemin = new Chemin(toile, {
            scenes: [{}],
            genre,
            defileur: toile.parentElement, // ne défile jamais : le visiteur reste devant la scène
            tracer: tracerApercu,
            cadreur: (largeur, hauteur) => cadrerPartie(largeur, hauteur, partie),
            auDessin: ({ plan: nouveau, vue }) => {
                if (nouveau !== plan) {
                    plan = nouveau;
                    const { x, z, rayon, cote } = plan.scenes[0];
                    const p = projeter(vue, x + cote * (rayon + ECART_TEXTE), 0, z);
                    texte.style.width = `${largeurEtiquette(cadrer(...partie.ecran), plan.scenes[0]) * vue.facteur}px`;
                    texte.style.left = `${p.x}px`; // à gauche de la scène : c'est son bord droit
                    texte.style.top = `${p.y}px`;
                    texte.style.setProperty('--facteur', vue.facteur);
                }
                const place = vise >= 0 ? chemin.placeDObjet(0, vise) : null;
                if (place) dessinerRepere(toile, place, vise + 1);
            },
        });
        return chemin;
    });
    if (chemins.some((chemin) => !chemin.ctx)) {
        chemins.forEach((chemin) => chemin.arreter());
        bloc.hidden = true;
        return null;
    }
    // Un seul format à la fois sur un petit écran : celui qui est caché ne dessine pas
    const observateur = new ResizeObserver(() => toiles.forEach((toile, i) => {
        const cachee = !toile.clientWidth;
        if (chemins[i].couverte !== cachee) chemins[i].couvrir(cachee);
    }));
    toiles.forEach((toile) => observateur.observe(toile));

    const expliquer = () => {
        const image = formulaire.querySelector(`[name="scene[objets][${vise}][image]"]`);
        if (!image) aide.textContent = 'L\'aperçu suit le formulaire. Le visiteur ne voit rien avant «\u00a0Enregistrer\u00a0».';
        else if (!image.value.trim().startsWith(medias)) aide.textContent = `Choisissez l'image de l'objet ${vise + 1} pour le voir ici.`;
        else aide.textContent = `L'objet ${vise + 1}, en cours de réglage, est entouré. Le visiteur ne voit pas ce repère.`;
    };

    function montrer() {
        expliquer();
        const saisie = new FormData(formulaire);
        const scene = sceneSaisie(saisie, contexte);
        const etat = JSON.stringify(scene);
        if (etat === montree) return;
        const autreMode = montree !== '' && saisie.get('scene[mode]') !== bloc.dataset.mode;
        montree = etat;
        bloc.dataset.mode = saisie.get('scene[mode]');
        toiles.forEach((toile) => toile.setAttribute('aria-label', decrire(scene)));
        chemins.forEach((chemin) => {
            chemin.changerScene(0, scene);
            if (autreMode) chemin.rejouer(0);
        });
    }

    const viser = (rang) => {
        vise = formulaire.querySelector('[name="scene[mode]"]:checked')?.value === 'composee' ? rang : -1;
        expliquer();
        chemins.forEach((chemin) => chemin.demander());
    };

    const reduire = () => {
        const { matches } = chemins[0].preference; // l'appareil le demande déjà : rien à choisir
        reduit.disabled = matches;
        if (matches) reduit.checked = true;
        rejouer.disabled = reduit.checked;
        chemins.forEach((chemin) => chemin.reduire(reduit.checked && !matches));
    };
    reduit.addEventListener('change', reduire);
    chemins[0].preference.addEventListener('change', () => {
        reduit.checked = chemins[0].preference.matches;
        reduire();
    });
    rejouer.addEventListener('click', () => chemins.forEach((chemin) => chemin.rejouer(0)));

    const boutons = [...bloc.querySelectorAll('button[data-format]')];
    boutons.forEach((bouton) => bouton.addEventListener('click', () => {
        for (const autre of boutons) {
            autre.classList.toggle('active', autre === bouton);
            autre.setAttribute('aria-pressed', String(autre === bouton));
            bloc.querySelector(`[data-vue="${autre.dataset.format}"]`).classList.toggle('montree', autre === bouton);
        }
    }));

    reduire();
    montrer();
    return { montrer, viser };
}
