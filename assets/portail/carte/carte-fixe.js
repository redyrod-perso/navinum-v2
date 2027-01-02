/* Carte vue de haut, sans 3D (#876) : petite carte du raccourci, et page entière en mouvements réduits, sans WebGL ou sur un appareil trop lent. */
import { ranger } from './etiquettes.js';
import { placerFixe } from './geo.js';

const SVG = 'http://www.w3.org/2000/svg';
/** Distance à un lieu, en part de la carte, jusqu'où toucher la carte le choisit : des lieux serrés restent faciles à viser. */
const PORTEE = 0.16;

/**
 * @param {HTMLElement} boite - vidée, puis remplie
 * @param {{tour: Object, carte: Object, image: string, noms: string[], choisir: (rang: number) => void}} options
 */
export function creerCarteFixe(boite, { tour, carte, image, noms, choisir }) {
    const { lieux } = tour, places = lieux.map((l) => placerFixe(l, carte));
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 1000');
    svg.setAttribute('aria-hidden', 'true');
    for (const p of tour.points) {
        const { x, y } = placerFixe(p, carte), rond = document.createElementNS(SVG, 'circle');
        rond.setAttribute('cx', x * 1000); rond.setAttribute('cy', y * 1000); rond.setAttribute('r', 3.2);
        svg.append(rond);
    }
    const ol = document.createElement('ol');
    const elements = noms.map((texte, i) => {
        const li = document.createElement('li'), bouton = document.createElement('button'), nom = document.createElement('span');
        bouton.type = 'button'; bouton.className = 'carte-point';
        bouton.style.left = `${places[i].x * 100}%`; bouton.style.top = `${places[i].y * 100}%`;
        nom.className = 'carte-nom-fixe'; nom.textContent = texte; nom.setAttribute('aria-hidden', 'true');
        bouton.addEventListener('click', (event) => { event.stopPropagation(); choisir(i); });
        li.append(bouton, nom); ol.append(li);
        return { bouton, nom };
    });
    boite.classList.add('carte-vue-fixe');
    boite.replaceChildren(Object.assign(new Image(), { src: image, alt: '', draggable: false }), svg, ol);
    const ecouteur = new AbortController();
    boite.addEventListener('click', (event) => {
        const r = boite.getBoundingClientRect(), x = (event.clientX - r.left) / r.width, y = (event.clientY - r.top) / r.height;
        const d = places.map((p) => Math.hypot(p.x - x, p.y - y)), i = d.indexOf(Math.min(...d));
        if (d[i] < PORTEE) choisir(i);
    }, { signal: ecouteur.signal });

    let courant = 0;
    const placerNoms = () => {
        const t = boite.clientWidth;
        if (!t) return;
        elements.forEach(({ bouton, nom }, i) => {
            const ici = i === courant;
            for (const el of [bouton, nom]) el.classList.toggle('ici', ici);
            if (ici) bouton.setAttribute('aria-current', 'true'); else bouton.removeAttribute('aria-current');
        });
        const textes = places.map((p, i) => ({ i, x: p.x * t, y: p.y * t, l: elements[i].nom.offsetWidth, h: elements[i].nom.offsetHeight, r: 9, haut: 9 }));
        const ronds = textes.map(({ i, x, y }) => ({ i, x: x - 8, y: y - 8, l: 16, h: 16 }));
        // Plusieurs ordres essayés : on garde celui qui place le plus de noms, le lieu choisi toujours en premier
        const ordres = [(n) => n.i, (n) => -n.i, (n) => n.y, (n) => -n.y, (n) => n.x, (n) => -n.x];
        const ou = ordres.map((cle) => ranger([...textes].sort((a, b) => (b.i === courant) - (a.i === courant) || cle(a) - cle(b)), ronds, { l: t, h: t })).reduce((a, b) => (b.size > a.size ? b : a));
        elements.forEach(({ nom }, i) => { const p = ou.get(i); nom.classList.toggle('sans-place', !p); if (p) nom.style.transform = `translate(${p.x}px, ${p.y}px)`; });
    };
    const observateur = new ResizeObserver(placerNoms);
    observateur.observe(boite);
    return {
        designer(i) { courant = i; placerNoms(); },
        /** Petit écran : la fiche peut cacher le bas de la carte. */
        approcher(i) { elements[i].bouton.scrollIntoView({ block: 'nearest', behavior: 'instant' }); },
        /** État d'un lieu : `etat` pour son dessin, `intitule` pour un lecteur d'écran. */
        decrire(i, etat, intitule) { elements[i].bouton.dataset.etat = etat; elements[i].bouton.setAttribute('aria-label', intitule); },
        arreter() { ecouteur.abort(); observateur.disconnect(); boite.replaceChildren(); },
    };
}
