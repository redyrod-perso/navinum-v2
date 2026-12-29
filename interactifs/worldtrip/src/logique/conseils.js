/*
 * Conseils en situation (#531, #582) : des bulles, la première fois seulement (boussole (#766), premier personnage à portée, première
 * mission, premier objet ramassé, premier monument), réglées dans l'admin (`tutoriel.bulles`, src/logique/tutoriel.js). Sans DOM (testé par
 * `npm test`) : quelle bulle montrer, jusqu'à quand, et où la poser. Affichage : src/ecrans/conseil.js.
 *
 * Une bulle ne bloque rien. Elle part avec « Compris », quand le geste est fait, ou après DUREE_CONSEIL à l'écran : elle
 * est alors vue (`api.dejaVu`) et ne revient pas.
 */

/** Temps d'affichage d'une bulle (ms), panneaux ouverts non comptés : au-delà, elle gênerait plus qu'elle n'aide. */
export const DUREE_CONSEIL = 30000;
/** Temps compté au plus entre deux images : onglet caché, le jeu ne dessine plus. */
const IMAGE_MAX = 1000;
/** Bulle qui revient si son occasion passe avant d'avoir servi : le joueur s'est éloigné du personnage. */
const REVIENT = ['personnage'];

/**
 * Suivi des bulles : une seule à la fois, la même jusqu'à ce qu'elle parte. Rien ne se montre avant `connaitre()` (la
 * mémoire du joueur est lue par le réseau).
 */
export function suiviConseils({ duree = DUREE_CONSEIL } = {}) {
    const vus = new Set();
    let connus = false;
    /** Bulle en cours : { moment, reste (ms), image (dernière image où elle était à l'écran, ou null) }. */
    let enCours = null;
    const fait = (moment) => {
        if (enCours?.moment === moment) enCours = null;
        if (vus.has(moment)) return false;
        vus.add(moment);
        return true;
    };
    return {
        /** Moments déjà vus, lus dans la mémoire du joueur ; ne reprend rien à ce que la page a appris entre-temps. */
        connaitre(moments) {
            if (!connus) moments.forEach((m) => vus.add(m));
            connus = true;
        },
        /** « Revoir le tutoriel » : toutes les bulles reviendront. */
        oublier() {
            vus.clear();
            connus = true;
            enCours = null;
        },
        /** Bulle déjà vue, ou mémoire pas encore lue : elle ne se montrera pas maintenant. */
        connait: (moment) => !connus || vus.has(moment),
        /** « Compris », ou geste fait : la bulle ne se montrera plus. Rend vrai si elle n'était pas déjà vue. */
        fait,
        /**
         * À chaque image. `candidats` : [{ moment, … }], ce dont on pourrait parler maintenant, le plus utile d'abord ;
         * `libre` : rien d'autre à cette place (panneau, traversée…). Rend { montrer : candidat ou null, finis : moments
         * vus à cette image, à retenir }.
         */
        pas({ candidats, libre, maintenant }) {
            const finis = [];
            const finir = (moment) => { if (fait(moment)) finis.push(moment); };
            if (!connus) return { montrer: null, finis };
            if (enCours && !candidats.some((c) => c.moment === enCours.moment)) {
                if (!REVIENT.includes(enCours.moment) && enCours.montree) finir(enCours.moment);
                enCours = null;
            }
            if (!enCours) {
                const suivant = candidats.find((c) => !vus.has(c.moment));
                if (suivant) enCours = { moment: suivant.moment, reste: duree, image: null, montree: false };
            }
            if (!enCours) return { montrer: null, finis };
            if (!libre) {
                enCours.image = null;
                return { montrer: null, finis };
            }
            if (enCours.image !== null) enCours.reste -= Math.min(IMAGE_MAX, maintenant - enCours.image);
            enCours.image = maintenant;
            enCours.montree = true;
            if (enCours.reste <= 0) {
                finir(enCours.moment);
                return { montrer: null, finis };
            }
            return { montrer: candidats.find((c) => c.moment === enCours.moment), finis };
        },
    };
}

/** Surface commune à deux rectangles { gauche, haut, droite, bas }. */
const commun = (a, b) => Math.max(0, Math.min(a.droite, b.droite) - Math.max(a.gauche, b.gauche))
    * Math.max(0, Math.min(a.bas, b.bas) - Math.max(a.haut, b.haut));

/** Distance minimale de la flèche au coin de la bulle (arrondi compris). */
const COIN = 20;

/**
 * Place une bulle à côté de l'élément dont elle parle. `cible` et `obstacles` : rectangles { gauche, haut, droite, bas }
 * de l'écran ; `bulle` et `ecran` : { largeur, hauteur } ; `cotes` : côtés de la cible essayés dans l'ordre (« dessus »,
 * « dessous », « gauche »). Garde la première place sans obstacle ; sinon la place libre la plus proche de la cible, sans
 * flèche (le halo la montre) ; sinon celle qui recouvre le moins. Toujours dans l'écran. Rend { x, y, cote, fleche } : coin
 * haut gauche, et position de la flèche le long du bord (px), ou null si elle ne montre pas la cible.
 */
export function placerConseil({ cible, bulle, ecran, obstacles = [], cotes = ['dessus', 'dessous'], marge = 8, ecart = 14 }) {
    const milieu = { x: (cible.gauche + cible.droite) / 2, y: (cible.haut + cible.bas) / 2 };
    const borner = (v, max) => Math.max(marge, Math.min(v, max - marge));
    const fin = { x: ecran.largeur - bulle.largeur, y: ecran.hauteur - bulle.hauteur };
    const places = cotes.flatMap((cote) => {
        // Au milieu de la cible, sinon décalée autant que la flèche le permet
        const glisser = (centre, taille) => [centre - taille / 2, centre - COIN, centre - taille + COIN];
        if (cote === 'gauche') return glisser(milieu.y, bulle.hauteur).map((y) => ({ cote, x: cible.gauche - ecart - bulle.largeur, y }));
        const y = cote === 'dessus' ? cible.haut - ecart - bulle.hauteur : cible.bas + ecart;
        // En dernier, calée d'un côté ou de l'autre de l'écran, sans flèche
        return [...glisser(milieu.x, bulle.largeur), marge, fin.x - marge].map((x) => ({ cote, x, y }));
    });
    const poser = ({ cote, x: x0, y: y0 }) => {
        const x = borner(x0, fin.x);
        const y = borner(y0, fin.y);
        const place = { gauche: x, haut: y, droite: x + bulle.largeur, bas: y + bulle.hauteur };
        const long = cote === 'gauche' ? { ou: milieu.y - y, taille: bulle.hauteur } : { ou: milieu.x - x, taille: bulle.largeur };
        return {
            x, y, cote,
            fleche: cote && long.ou >= COIN && long.ou <= long.taille - COIN ? long.ou : null,
            gene: [cible, ...obstacles].reduce((somme, o) => somme + commun(place, o), 0),
            loin: Math.hypot(x + bulle.largeur / 2 - milieu.x, y + bulle.hauteur / 2 - milieu.y),
        };
    };
    const rendre = ({ x, y, cote, fleche }) => ({ x, y, cote, fleche });
    const essais = places.map(poser);
    const juste = essais.find((p) => p.gene === 0 && p.fleche !== null) ?? essais.find((p) => p.gene === 0);
    if (juste) return rendre(juste);
    // Plus rien autour de la cible : contre un autre élément
    const xs = [marge, fin.x - marge, ...obstacles.flatMap((o) => [o.droite + marge, o.gauche - marge - bulle.largeur])];
    const ys = [cible.bas + ecart, ...obstacles.flatMap((o) => [o.bas + marge, o.haut - marge - bulle.hauteur])];
    const ailleurs = xs.flatMap((x) => ys.map((y) => poser({ cote: null, x, y })));
    return rendre([...essais, ...ailleurs].sort((a, b) => a.gene - b.gene || a.loin - b.loin)[0]);
}
